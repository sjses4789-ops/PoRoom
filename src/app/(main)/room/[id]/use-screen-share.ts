"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";

// 참여자 카드에 "작업 중인 화면"을 픽셀이 깨진 모자이크처럼 보여주기
// 위한 캡처 크기/화질. 처음엔 160×90에 화질(quality)만 낮췄더니 카드
// 크기(약 240~300px 폭)로 늘렸을 때 배율이 1.5~2배 정도밖에 안 돼서
// JPEG 압축으로 인한 "흐릿함"에 가까웠다 — 진짜 "블록이 보이는" 느낌을
// 내려면 원본 해상도 자체를 아주 작게 잡아서 늘렸을 때 낱개 픽셀이
// 또렷한 색 블록으로 보이게 해야 한다. 해상도 자체가 이미 세부 내용을
// 다 지워버리므로, 화질(quality)은 오히려 높여서 블록 색이 추가로
// 뭉개지지 않고 선명하게 나오도록 한다.
//
// 캡처 폭·높이를 고정값으로 두면 공유한 창의 실제 비율(가로로 넓은
// 창이든 세로로 긴 창이든)과 달라 이미지가 눌리거나 늘어나 보인다 —
// 그래서 긴 변 기준 칸 수(TARGET_CELLS)만 고정하고, 공유 시작 시
// 트랙의 실제 가로세로 비율을 읽어 짧은 변 칸 수를 그 비율에 맞게
// 계산한다(computeCaptureSize).
// 긴 변 기준 칸 수. 44칸까지 줄였다가 사용자 요청으로 100칸까지 다시 올렸다 — 1920px 화면 기준 칸당
// 약 19px라 큰 제목 정도는 윤곽이 보일 수 있고, 타이핑으로 글이 늘어나는 변화는 더 세밀하게 보인다.
// 줄이면 블록이 굵어져 "픽셀이 깨진" 느낌이 강해진다.
const TARGET_CELLS_LONG_SIDE = 100;
const CAPTURE_INTERVAL_MS = 2000;
// JPEG는 8×8 블록 단위로 압축하며 경계를 번지게 해서 작은 이미지에서 흐려 보인다. 이미지가 수십
// 픽셀짜리라 PNG도 용량이 수 KB뿐이므로, 블록 경계가 그대로 살아 있는 PNG로 보낸다.

// 공유 중에는 방 탭이 보통 백그라운드(집필 프로그램이 앞)에 있는데, 브라우저는 숨겨진 탭의
// setInterval을 1초 단위로, 5분쯤 지나면 분 단위로까지 늦춘다 — 그러면 프레임이 몇 초~1분에
// 한 번만 나가서 보는 쪽이 "공유가 끊겼다"고 보고 화면을 지워 버린다. 웹 워커의 타이머는 이
// 제한을 받지 않으므로, 박자는 워커가 세고 캡처는 그 신호를 받아 메인 스레드에서 한다.
function startTicker(ms: number, onTick: () => void): () => void {
  try {
    const url = URL.createObjectURL(
      new Blob([`setInterval(function(){postMessage(0)},${ms})`], { type: "text/javascript" })
    );
    const worker = new Worker(url);
    worker.onmessage = onTick;
    return () => {
      worker.terminate();
      URL.revokeObjectURL(url);
    };
  } catch {
    const id = setInterval(onTick, ms);
    return () => clearInterval(id);
  }
}

// 가장 최근 화면 프레임을 돌려주는 읽기 도구. <video>에 그려진 화면은 탭이 백그라운드로 가면
// 브라우저가 화면 갱신(렌더링)을 멈춰서 drawImage가 "마지막으로 그려진 한 장"만 계속 돌려준다
// — 공유한 화면의 첫 장만 보이고 이후 프레임이 안 바뀌던 원인이다. 그래서 가능하면 트랙에서
// 프레임을 직접 읽는 방법(MediaStreamTrackProcessor → ImageCapture)을 먼저 쓰고, 둘 다 없는
// 브라우저에서만 <video>로 대신한다.
type FrameSource = {
  /** 최신 프레임을 돌려준다(아직 없으면 null). 쓴 뒤 close가 있으면 불러야 한다. */
  grab: () => Promise<{ image: CanvasImageSource; width: number; height: number; close?: () => void } | null>;
  dispose: () => void;
};

type TrackProcessorCtor = new (init: { track: MediaStreamTrack }) => {
  readable: ReadableStream<VideoFrame>;
};

function createFrameSource(track: MediaStreamTrack | undefined, video: HTMLVideoElement): FrameSource {
  const fromVideo: FrameSource["grab"] = async () => {
    if (video.readyState < 2 || video.videoWidth <= 0) return null;
    return { image: video, width: video.videoWidth, height: video.videoHeight };
  };

  const Processor = (globalThis as unknown as { MediaStreamTrackProcessor?: TrackProcessorCtor })
    .MediaStreamTrackProcessor;
  if (track && Processor) {
    try {
      const reader = new Processor({ track }).readable.getReader();
      let latest: VideoFrame | null = null;
      let disposed = false;
      (async () => {
        try {
          while (!disposed) {
            const { value, done } = await reader.read();
            if (done) break;
            latest?.close();
            latest = value;
          }
        } catch {
          // 트랙이 끝나면 읽기가 실패한다 — 정상 종료 경로.
        }
      })();
      return {
        grab: async () => {
          if (!latest) return fromVideo();
          return { image: latest, width: latest.displayWidth, height: latest.displayHeight };
        },
        dispose: () => {
          disposed = true;
          reader.cancel().catch(() => {});
          latest?.close();
          latest = null;
        },
      };
    } catch {
      // 지원하지 않는 환경 — 아래 방법으로 넘어간다.
    }
  }

  const Capture = (globalThis as unknown as {
    ImageCapture?: new (t: MediaStreamTrack) => { grabFrame: () => Promise<ImageBitmap> };
  }).ImageCapture;
  if (track && Capture) {
    const capture = new Capture(track);
    return {
      grab: async () => {
        try {
          const bitmap = await capture.grabFrame();
          return { image: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() };
        } catch {
          return fromVideo();
        }
      },
      dispose: () => {},
    };
  }

  return { grab: fromVideo, dispose: () => {} };
}

function computeCaptureSize(srcWidth: number, srcHeight: number): { width: number; height: number } {
  const aspect = (srcWidth || 16) / (srcHeight || 9);
  return aspect >= 1
    ? { width: TARGET_CELLS_LONG_SIDE, height: Math.max(1, Math.round(TARGET_CELLS_LONG_SIDE / aspect)) }
    : { width: Math.max(1, Math.round(TARGET_CELLS_LONG_SIDE * aspect)), height: TARGET_CELLS_LONG_SIDE };
}

// 화면/창 공유를 시작·중지하고, 주기적으로 저해상도 프레임을 캡처해
// onFrame으로 넘겨준다(실제 브로드캐스트는 호출부 책임 — 이 훅은 캡처만
// 담당). onStop은 사용자가 브라우저 자체 "공유 중지" 바를 눌러 트랙이
// 끊겼을 때도 불린다.
export function useScreenShare(onFrame: (dataUrl: string) => void, onStop: () => void) {
  const t = useTranslations("room.participantCard");
  const [isSharing, setIsSharing] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stopTickerRef = useRef<(() => void) | null>(null);
  const sourceRef = useRef<FrameSource | null>(null);
  // 작은 창 쪽에서 화면을 고른 경우, 그 창이 닫히면 공유도 끝내기 위한 정리 함수.
  const detachRef = useRef<(() => void) | null>(null);
  const onFrameRef = useRef(onFrame);
  const onStopRef = useRef(onStop);
  useEffect(() => {
    onFrameRef.current = onFrame;
    onStopRef.current = onStop;
  }, [onFrame, onStop]);

  const stop = useCallback(() => {
    detachRef.current?.();
    detachRef.current = null;
    stopTickerRef.current?.();
    stopTickerRef.current = null;
    sourceRef.current?.dispose();
    sourceRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    videoRef.current = null;
    setPreviewUrl(null);
    setIsSharing((prev) => {
      if (prev) onStopRef.current();
      return false;
    });
  }, []);

  // fallback: 작은 창(PiP)에서 누른 경우의 그 창. 먼저 방 탭에서 화면 선택을 띄워 보고(작은 창을 닫아도
  // 공유가 유지된다), 브라우저가 방 탭에서는 안 된다고 하면 작은 창에서 다시 띄운다. 둘 다 안 되면 "blocked".
  const start = useCallback(async (fallback?: Window): Promise<"blocked" | void> => {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getDisplayMedia) {
      window.alert(t("shareUnsupported"));
      return;
    }

    const options = { video: true, audio: false };
    // 선택 창에서 취소했거나 권한을 거부한 경우(NotAllowedError)는 조용히 무시.
    const cancelled = (e: unknown) => (e as { name?: string } | null)?.name === "NotAllowedError";
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getDisplayMedia(options);
    } catch (e) {
      if (!fallback || cancelled(e)) return;
      try {
        stream = await fallback.navigator.mediaDevices.getDisplayMedia(options);
      } catch (e2) {
        return cancelled(e2) ? undefined : "blocked";
      }
      fallback.addEventListener("pagehide", stop);
      detachRef.current = () => fallback.removeEventListener("pagehide", stop);
    }

    streamRef.current = stream;
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.srcObject = stream;
    videoRef.current = video;
    try {
      await video.play();
    } catch {
      // 일부 브라우저는 자동재생을 막기도 하지만, 캡처 자체는 프레임이
      // 준비되는 대로 계속 시도하면 되므로 여기서 중단하지 않는다.
    }

    const videoTrack = stream.getVideoTracks()[0];
    const initial = videoTrack?.getSettings();
    const initialSize = computeCaptureSize(initial?.width ?? 16, initial?.height ?? 9);

    const canvas = document.createElement("canvas");
    canvas.width = initialSize.width;
    canvas.height = initialSize.height;
    canvasRef.current = canvas;
    const ctx = canvas.getContext("2d");
    // 큰 화면을 작은 캔버스로 줄일 때 고품질 보간을 써야 칸 안의 글자 밀도가 평균 색으로 반영된다
    // (기본값은 일부 픽셀만 건너뛰어 뽑아 글이 늘어나도 변화가 안 보일 수 있다).
    if (ctx) ctx.imageSmoothingQuality = "high";

    const source = createFrameSource(videoTrack, video);
    sourceRef.current = source;

    let capturing = false;
    const captureFrame = async () => {
      if (!ctx || capturing) return;
      capturing = true;
      try {
        const frame = await source.grab();
        if (!frame || frame.width <= 0 || frame.height <= 0) return;
        // 공유 중 창 크기를 바꾸면 비율이 달라지므로, 매 프레임 실제 영상 크기를 읽어 캔버스 비율을
        // 맞춘다 — 고정 크기에 그리면 화면이 눌리거나 늘어난다.
        const size = computeCaptureSize(frame.width, frame.height);
        if (canvas.width !== size.width || canvas.height !== size.height) {
          canvas.width = size.width;
          canvas.height = size.height;
          ctx.imageSmoothingQuality = "high";
        }
        ctx.drawImage(frame.image, 0, 0, canvas.width, canvas.height);
        frame.close?.();
        const dataUrl = canvas.toDataURL("image/png");
        setPreviewUrl(dataUrl);
        onFrameRef.current(dataUrl);
      } catch {
        // 프레임을 읽는 순간 트랙이 새 프레임으로 바뀌어 닫혔을 수 있다 — 이번 박자만 건너뛰고 다음 박자에 다시 한다.
      } finally {
        capturing = false;
      }
    };

    // 참여자가 브라우저 자체의 "공유 중지" 버튼을 눌러도 여기서 감지해
    // 같은 정리 경로를 탄다.
    videoTrack?.addEventListener("ended", stop);

    setIsSharing(true);
    void captureFrame();
    stopTickerRef.current = startTicker(CAPTURE_INTERVAL_MS, () => void captureFrame());
  }, [stop, t]);

  const toggle = useCallback(() => {
    if (isSharing) stop();
    else void start();
  }, [isSharing, start, stop]);
  const toggleFrom = useCallback(
    async (win: Window) => (isSharing ? stop() : start(win)),
    [isSharing, start, stop]
  );

  // 방을 나가거나 컴포넌트가 사라질 때 공유 중이던 스트림을 정리한다.
  useEffect(() => stop, [stop]);

  return { isSharing, previewUrl, toggle, toggleFrom };
}
