"use client";

import Image from "next/image";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { useTranslations } from "next-intl";
import { characterSrc } from "@/lib/characters";
import { workStatusBg } from "@/lib/work-status-colors";
import { PomodoroDonut } from "./pomodoro-donut";
import type { ParticipantData } from "./participant-card";
import type { Phase } from "./use-pomodoro";

// 항상 위에 떠 있는 작은 창(Document Picture-in-Picture). PC의 크롬·엣지·파이어폭스에서만 지원해서,
// 지원하지 않는 곳에서는 버튼 자체를 보여 주지 않는다. 방 페이지를 벗어나면 함께 닫힌다.

type PipApi = { requestWindow(options: { width: number; height: number }): Promise<Window> };
const pipApi = () => (window as Window & { documentPictureInPicture?: PipApi }).documentPictureInPicture;
const subscribeNever = () => () => {};

const PHASE_COLOR: Record<Phase | "idle", string> = {
  focus: "#c17b7b",
  break: "#7b93c1",
  idle: "#d4d4d4",
};

type Props = {
  roomName: string;
  phase: Phase | "idle";
  running: boolean;
  remainingSeconds: number;
  elapsedFraction: number;
  started: boolean;
  start: () => void;
  pause: () => void;
  reset: () => void;
  participants: ParticipantData[];
  /** 작은 창이 열려 있는 동안 1초마다 — 뒤에 있는 탭의 타이머는 느려지므로 작은 창이 대신 깨운다. */
  onTick: () => void;
};

export function RoomPip(props: Props) {
  const { roomName, onTick } = props;
  const t = useTranslations("room.pip");
  const supported = useSyncExternalStore(subscribeNever, () => Boolean(pipApi()), () => false);
  // glass: 개인 설정의 화면 스타일을 작은 창도 따라간다.
  const [pip, setPip] = useState<{ win: Window; root: HTMLElement; glass: boolean } | null>(null);
  const [failed, setFailed] = useState(false);
  const onTickRef = useRef(onTick);
  useEffect(() => {
    onTickRef.current = onTick;
  });

  useEffect(() => {
    if (!pip) return;
    const { win } = pip;
    const timer = win.setInterval(() => onTickRef.current(), 1000);
    // 작은 창이 열린 채 다크/라이트를 바꿔도 따라간다.
    const theme = new MutationObserver(() => {
      win.document.documentElement.className = document.documentElement.className;
    });
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    const closed = () => setPip(null);
    win.addEventListener("pagehide", closed);
    return () => {
      win.clearInterval(timer);
      theme.disconnect();
      win.removeEventListener("pagehide", closed);
      win.close();
    };
  }, [pip]);

  if (!supported) return null;

  async function toggle() {
    if (pip) {
      pip.win.close();
      return;
    }
    setFailed(false);
    try {
      const win = await pipApi()!.requestWindow({ width: 340, height: 440 });
      const doc = win.document;
      for (const node of document.querySelectorAll('link[rel="stylesheet"], style')) {
        doc.head.append(node.cloneNode(true));
      }
      doc.documentElement.className = document.documentElement.className;
      doc.documentElement.lang = document.documentElement.lang;
      doc.title = roomName;
      const root = doc.createElement("div");
      doc.body.append(root);
      setPip({ win, root, glass: Boolean(document.querySelector(".ui-glass")) });
    } catch {
      setFailed(true);
    }
  }

  return (
    <div className="flex flex-col gap-1.5">
      <button
        type="button"
        onClick={toggle}
        className="rounded-md border border-neutral-200 px-3 py-2 text-xs font-medium text-neutral-600 transition hover:bg-neutral-50 dark:border-neutral-700 dark:text-neutral-300 dark:hover:bg-neutral-800"
      >
        ⧉ {pip ? t("close") : t("open")}
      </button>
      <p className="text-center text-[11px] text-neutral-400">{failed ? t("failed") : t("hint")}</p>
      {pip && createPortal(<PipContent {...props} glass={pip.glass} />, pip.root)}
    </div>
  );
}

function PipContent({
  roomName,
  phase,
  running,
  remainingSeconds,
  elapsedFraction,
  started,
  start,
  pause,
  reset,
  participants,
  glass,
}: Props & { glass: boolean }) {
  const t = useTranslations("room.pip");
  const tTimer = useTranslations("room.pomodoroPanel");
  const tCommon = useTranslations("room.common");
  const color = PHASE_COLOR[phase];
  const mm = String(Math.floor(remainingSeconds / 60)).padStart(2, "0");
  const ss = String(remainingSeconds % 60).padStart(2, "0");
  const status = tTimer(phase === "idle" ? "status.idle" : !running ? "status.paused" : `status.${phase}`);
  const online = participants.filter((p) => p.isSelf || p.presence !== "offline");
  const offlineCount = participants.length - online.length;

  return (
    <div className={`flex min-h-screen flex-col gap-2.5 p-2.5 ${glass ? "ui-glass" : "bg-white dark:bg-neutral-950"}`}>
      <div className="flex items-center gap-3 rounded-sm border border-neutral-400 px-3 py-2.5 dark:border-neutral-600">
        <div className="relative shrink-0">
          <PomodoroDonut progress={elapsedFraction} color={color} size={80} strokeWidth={10} />
          <span className="absolute inset-0 flex items-center justify-center text-lg font-bold tabular-nums text-neutral-900 dark:text-white">
            {mm}:{ss}
          </span>
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs text-neutral-500 dark:text-neutral-400">{roomName}</p>
          <p className="text-sm font-semibold" style={{ color: phase === "idle" || !running ? "#8a8a8a" : color }}>
            {status}
          </p>
          <div className="mt-1.5 flex gap-1.5">
            {!running ? (
              <button
                type="button"
                onClick={start}
                aria-label={started ? tTimer("resume") : tTimer("start")}
                title={started ? tTimer("resume") : tTimer("start")}
                className="flex h-8 w-9 items-center justify-center rounded-md bg-neutral-900 text-sm text-white transition hover:bg-neutral-700 dark:bg-white dark:text-neutral-900"
              >
                ▶
              </button>
            ) : (
              <button
                type="button"
                onClick={pause}
                aria-label={tTimer("pause")}
                title={tTimer("pause")}
                className="flex h-8 w-9 items-center justify-center rounded-md border border-neutral-200 text-sm text-neutral-700 transition hover:bg-neutral-50 dark:border-neutral-700 dark:text-neutral-300 dark:hover:bg-neutral-800"
              >
                ❚❚
              </button>
            )}
            <button
              type="button"
              onClick={reset}
              aria-label={tTimer("reset")}
              title={tTimer("reset")}
              className="flex h-8 w-9 items-center justify-center rounded-md border border-neutral-200 text-sm text-neutral-700 transition hover:bg-neutral-50 dark:border-neutral-700 dark:text-neutral-300 dark:hover:bg-neutral-800"
            >
              ↺
            </button>
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between text-xs">
        <span className="font-semibold text-neutral-900 dark:text-white">{t("online", { count: online.length })}</span>
        {offlineCount > 0 && <span className="text-neutral-400">{t("offline", { count: offlineCount })}</span>}
      </div>

      {/* 창을 넓히면 한 줄에 더 많이 들어간다. */}
      <div className="grid grid-cols-[repeat(auto-fill,minmax(92px,1fr))] gap-1.5">
        {online.map((p) => {
          const bg = workStatusBg(p.workStatus);
          const src = characterSrc(p.characterId);
          const chars = p.recordsVisible
            ? `${p.accumulatedChars.toLocaleString()}${p.position === "webtoon" ? tCommon("cutUnit") : tCommon("charUnit")}`
            : tCommon("recordsPrivate");
          return (
            <div
              key={p.id}
              data-pip-card=""
              data-self={p.isSelf ? "" : undefined}
              data-tint={bg ? "" : undefined}
              style={bg ? ({ backgroundColor: bg, "--tint": bg } as React.CSSProperties) : undefined}
              className={`flex min-w-0 flex-col gap-1 rounded-sm border p-1.5 ${
                p.isSelf ? "border-neutral-900 dark:border-white" : "border-neutral-200 dark:border-neutral-700"
              } ${bg ? "" : "bg-white dark:bg-neutral-900"}`}
            >
              <div className="relative aspect-[4/3] w-full overflow-hidden rounded-md bg-neutral-50">
                {src && <Image src={src} alt="" fill sizes="120px" loading="eager" className="object-cover" />}
                <div className="absolute left-0.5 top-0.5 rounded-full bg-white/90 p-px">
                  <PomodoroDonut progress={p.elapsedFraction} color={PHASE_COLOR[p.phase]} size={20} strokeWidth={4} />
                </div>
                {p.isOwner && <span className="absolute right-1 top-0.5 text-[11px] text-[#F2B705]">♛</span>}
              </div>
              <p className={`truncate text-[11px] font-medium ${bg ? "text-neutral-900" : "text-neutral-900 dark:text-white"}`}>
                {p.name}
                {p.isSelf ? ` (${tCommon("self")})` : ""}
              </p>
              <p className={`truncate text-[10px] ${bg ? "text-neutral-600" : "text-neutral-500 dark:text-neutral-400"}`}>
                {[p.workStatus, chars].filter(Boolean).join(" · ")}
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
}
