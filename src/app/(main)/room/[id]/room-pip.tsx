"use client";

import Image from "next/image";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { useTranslations } from "next-intl";
import { characterSrc } from "@/lib/characters";
import { chatBubbleClass } from "@/lib/palette";
import { workStatusBg } from "@/lib/work-status-colors";
import { PomodoroDonut } from "./pomodoro-donut";
import { WorkStatusPicker } from "./work-status-picker";
import type { CharCounter } from "./char-input";
import type { ChatAnnouncement } from "./chat-panel";
import type { ParticipantData } from "./participant-card";
import type { Phase } from "./use-pomodoro";

// 항상 위에 떠 있는 작은 창(Document Picture-in-Picture). PC의 크롬·엣지·파이어폭스에서만 지원해서,
// 지원하지 않는 곳에서는 버튼 자체를 보여 주지 않는다. 방 페이지를 벗어나면 함께 닫힌다.

type PipApi = { requestWindow(options: { width: number; height: number }): Promise<Window> };
const pipApi = () => (window as Window & { documentPictureInPicture?: PipApi }).documentPictureInPicture;
const subscribeNever = () => () => {};
const BUBBLE_MS = 7000;

const PHASE_COLOR: Record<Phase | "idle", string> = {
  focus: "#c17b7b",
  break: "#7b93c1",
  idle: "#d4d4d4",
};

type Timer = {
  phase: Phase | "idle";
  running: boolean;
  remainingSeconds: number;
  elapsedFraction: number;
  started: boolean;
  focusMinutes: number;
  breakMinutes: number;
  onChangeFocus: (v: number) => void;
  onChangeBreak: (v: number) => void;
  start: () => void;
  pause: () => void;
  reset: () => void;
};

type Chars = {
  counter: CharCounter;
  position: "novelist" | "webtoon";
  onAdd: (n: number) => void;
  onActivity: () => void;
};

type Props = {
  roomName: string;
  timer: Timer;
  chars: Chars;
  participants: ParticipantData[];
  /** 말풍선을 띄우지 않을 사람(차단한/나를 차단한 사람). */
  hiddenIds: string[];
  chatFeed: { subscribe: (listener: (m: ChatAnnouncement) => void) => () => void };
  /** 채팅을 열면 그 자리를 알려 준다(채팅창이 그 안에 그린다). 닫으면 null. */
  onChatNode: (node: HTMLElement | null) => void;
  frameOf: (userId: string) => string | null;
  isSharing: boolean;
  onToggleShare: (win: Window) => Promise<"blocked" | void>;
  onChangeWorkStatus: (status: string | null) => void;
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
      const win = await pipApi()!.requestWindow({ width: 440, height: 560 });
      const doc = win.document;
      for (const node of document.querySelectorAll('link[rel="stylesheet"], style')) {
        const copy = node.cloneNode(true) as HTMLElement;
        if (copy instanceof HTMLLinkElement) copy.href = (node as HTMLLinkElement).href;
        doc.head.append(copy);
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
      {pip && createPortal(<PipContent {...props} glass={pip.glass} win={pip.win} />, pip.root)}
    </div>
  );
}

const CARD = "rounded-sm border border-neutral-400 p-2 dark:border-neutral-600";
// 좁은 입력칸에서 숫자 위아래 버튼이 자리를 차지하지 않게.
const NO_SPIN = "[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none";
const PILL = "rounded-full border border-neutral-200 px-2.5 py-1 text-[11px] font-medium transition hover:bg-neutral-50 dark:border-neutral-700 dark:hover:bg-neutral-800";
const FIELD =
  "w-full min-w-0 rounded-md border border-neutral-200 bg-white px-2 py-1 text-sm text-neutral-900 outline-none focus:border-neutral-400 disabled:opacity-60 dark:border-neutral-700 dark:bg-neutral-900 dark:text-white";
const SUB_BUTTON =
  "flex h-7 w-9 items-center justify-center rounded-md border border-neutral-200 text-sm text-neutral-700 transition hover:bg-neutral-50 dark:border-neutral-700 dark:text-neutral-300 dark:hover:bg-neutral-800";
const MAIN_BUTTON =
  "rounded-md bg-neutral-900 text-white transition hover:bg-neutral-700 disabled:opacity-50 dark:bg-white dark:text-neutral-900";

function PipTimer({ timer }: { timer: Timer }) {
  const t = useTranslations("room.pomodoroPanel");
  const tPip = useTranslations("room.pip");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const { phase, running, started } = timer;
  const color = PHASE_COLOR[phase];
  const mm = String(Math.floor(timer.remainingSeconds / 60)).padStart(2, "0");
  const ss = String(timer.remainingSeconds % 60).padStart(2, "0");
  const status = t(phase === "idle" ? "status.idle" : !running ? "status.paused" : `status.${phase}`);
  const durations = [
    [t("focusLabel"), timer.focusMinutes, timer.onChangeFocus],
    [t("breakLabel"), timer.breakMinutes, timer.onChangeBreak],
  ] as const;

  return (
    <div data-pip-pane="" className={`relative flex shrink-0 grow items-center justify-center ${CARD}`}>
      <button
        type="button"
        onClick={() => setSettingsOpen((open) => !open)}
        aria-expanded={settingsOpen}
        aria-label={tPip("timeSettings")}
        title={tPip("timeSettings")}
        className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full text-base font-bold leading-none text-neutral-500 transition hover:bg-neutral-100 dark:text-neutral-400 dark:hover:bg-neutral-800"
      >
        ⋮
      </button>
      {settingsOpen && (
        <>
          <div onClick={() => setSettingsOpen(false)} className="fixed inset-0 z-10" />
          <div
            data-pip-pop=""
            className="absolute right-1 top-8 z-20 flex w-36 flex-col gap-1.5 rounded-lg border border-neutral-300 bg-white p-2.5 shadow-xl dark:border-neutral-700 dark:bg-neutral-900"
          >
            {durations.map(([label, value, onChange]) => (
              <label key={label} className="flex items-center justify-between gap-2 text-[11px] text-neutral-500 dark:text-neutral-400">
                {label}
                <input
                  type="number"
                  min={1}
                  value={value}
                  // 방 화면과 같이, 타이머가 시작된 뒤에는 초기화해야 시간을 바꿀 수 있다.
                  disabled={started}
                  onChange={(e) => onChange(Number(e.target.value) || 1)}
                  onKeyDown={(e) => e.key === "Enter" && setSettingsOpen(false)}
                  className={`${FIELD} w-16! text-center`}
                />
              </label>
            ))}
            {started && <p className="text-[10px] leading-snug text-neutral-400">{tPip("resetFirst")}</p>}
          </div>
        </>
      )}
      <div className="flex items-center gap-2 pr-3">
        <div className="relative shrink-0">
          <PomodoroDonut progress={timer.elapsedFraction} color={color} size={80} strokeWidth={10} />
          <span className="absolute inset-0 flex items-center justify-center text-lg font-bold tabular-nums text-neutral-900 dark:text-white">
            {mm}:{ss}
          </span>
        </div>
        <div className="flex flex-col items-center gap-1">
          {!running ? (
            <button
              type="button"
              onClick={timer.start}
              aria-label={started ? t("resume") : t("start")}
              title={started ? t("resume") : t("start")}
              className={`flex h-7 w-9 items-center justify-center text-sm ${MAIN_BUTTON}`}
            >
              ▶
            </button>
          ) : (
            <button type="button" onClick={timer.pause} aria-label={t("pause")} title={t("pause")} className={SUB_BUTTON}>
              ❚❚
            </button>
          )}
          <button type="button" onClick={timer.reset} aria-label={t("reset")} title={t("reset")} className={SUB_BUTTON}>
            ↺
          </button>
          <p className="whitespace-nowrap text-[10px] font-semibold" style={{ color: phase === "idle" || !running ? "#8a8a8a" : color }}>
            {status}
          </p>
        </div>
      </div>
    </div>
  );
}

function PipChars({ chars }: { chars: Chars }) {
  const t = useTranslations("room.charInput");
  const tCommon = useTranslations("room.common");
  const [cutInput, setCutInput] = useState("");
  const { counter, onAdd, onActivity } = chars;
  const box = `flex min-w-[9.5rem] flex-1 basis-0 flex-col justify-center gap-1.5 ${CARD}`;
  const action = `shrink-0 px-2.5 py-1 text-[11px] font-medium ${MAIN_BUTTON}`;
  const field = `${FIELD} ${NO_SPIN} text-xs!`;

  if (chars.position === "webtoon") {
    const cuts = Math.max(0, Math.floor(Number(cutInput)) || 0);
    const addCuts = () => {
      if (cuts <= 0) return;
      onAdd(cuts);
      setCutInput("");
    };
    return (
      <div data-pip-pane="" className={box}>
        <p className="truncate text-[11px] font-semibold text-neutral-900 dark:text-white">{t("webtoon.title")}</p>
        <div className="flex items-end gap-1.5">
          <label className="flex min-w-0 flex-1 flex-col gap-0.5 text-[10px] text-neutral-500">
            <span className="truncate">{t("webtoon.cutCountLabel")}</span>
            <input
              type="number"
              min={0}
              value={cutInput}
              onChange={(e) => {
                setCutInput(e.target.value);
                onActivity();
              }}
              onKeyDown={(e) => e.key === "Enter" && !e.nativeEvent.isComposing && addCuts()}
              className={field}
            />
          </label>
          <button type="button" onClick={addCuts} disabled={cuts <= 0} className={action}>
            {t("webtoon.addLabel")}
          </button>
        </div>
      </div>
    );
  }

  const { delta } = counter;
  return (
    <div data-pip-pane="" className={box}>
      <div className="flex items-center gap-1.5">
        <p className="min-w-0 flex-1 truncate text-[11px] font-semibold text-neutral-900 dark:text-white">{t("title")}</p>
        <span className={`shrink-0 text-[10px] tabular-nums ${delta < 0 ? "text-red-500" : "text-neutral-400"}`}>
          {delta > 0 ? "+" : ""}
          {delta.toLocaleString()}
          {tCommon("charUnit")}
        </span>
        <button type="button" onClick={counter.record} disabled={delta === 0} className={action}>
          {t("calculate")}
        </button>
      </div>
      <div className="flex gap-1.5">
        <label className="flex min-w-0 flex-1 flex-col gap-0.5 text-[10px] text-neutral-500">
          <span className="truncate">{t("startChars")}</span>
          <input
            type="number"
            min={0}
            value={counter.baseline}
            onChange={(e) => counter.setBaseline(e.target.value)}
            className={field}
          />
        </label>
        <label className="flex min-w-0 flex-1 flex-col gap-0.5 text-[10px] text-neutral-500">
          <span className="truncate">{t("currentChars")}</span>
          <input
            type="number"
            min={0}
            value={counter.current}
            onChange={(e) => {
              counter.setCurrent(e.target.value);
              onActivity();
            }}
            onKeyDown={(e) => e.key === "Enter" && !e.nativeEvent.isComposing && counter.record()}
            className={field}
          />
        </label>
      </div>
    </div>
  );
}

type Bubble = { text: string | null; whisper: boolean; color: string | null; until: number };

function PipContent({
  timer,
  chars,
  participants,
  hiddenIds,
  chatFeed,
  onChatNode,
  frameOf,
  isSharing,
  onToggleShare,
  onChangeWorkStatus,
  glass,
  win,
}: Props & { glass: boolean; win: Window }) {
  const t = useTranslations("room.pip");
  const tCommon = useTranslations("room.common");
  const [bubbles, setBubbles] = useState<Record<string, Bubble>>({});
  const [zoomId, setZoomId] = useState<string | null>(null);
  const [shareBlocked, setShareBlocked] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);

  useEffect(
    () =>
      chatFeed.subscribe((m) =>
        setBubbles((prev) => ({
          ...prev,
          [m.userId]: {
            text: m.imagePath ? null : m.content,
            whisper: Boolean(m.targetUserId),
            color: m.color,
            until: Date.now() + BUBBLE_MS,
          },
        }))
      ),
    [chatFeed]
  );
  // 지난 말풍선 지우기 — 뒤에 있는 탭의 타이머는 느려서 작은 창의 타이머를 쓴다.
  useEffect(() => {
    const id = win.setInterval(() => {
      setBubbles((prev) => {
        const now = Date.now();
        const rest = Object.entries(prev).filter(([, b]) => b.until > now);
        return rest.length === Object.keys(prev).length ? prev : Object.fromEntries(rest);
      });
    }, 1000);
    return () => win.clearInterval(id);
  }, [win]);

  // 리퀴드 글래스: 방 화면처럼 유리판의 빛이 마우스를 따라다닌다(방 화면의 것은 작은 창까지 닿지 않는다).
  useEffect(() => {
    if (!glass) return;
    const move = (e: PointerEvent) => {
      const pane = (e.target as Element | null)?.closest?.<HTMLElement>("[data-pip-pane], [data-pip-card]");
      if (!pane) return;
      const rect = pane.getBoundingClientRect();
      pane.style.setProperty("--mx", `${e.clientX - rect.left}px`);
      pane.style.setProperty("--my", `${e.clientY - rect.top}px`);
    };
    win.document.addEventListener("pointermove", move, { passive: true });
    return () => win.document.removeEventListener("pointermove", move);
  }, [glass, win]);

  const connected = participants.filter((p) => p.isSelf || p.presence !== "offline");
  // 접속 표시가 늦게 따라오는 사람이 채팅을 치면 말풍선을 띄울 카드가 있어야 한다.
  const shown = participants.filter((p) => p.isSelf || p.presence !== "offline" || bubbles[p.id]);
  const zoomed = zoomId ? participants.find((p) => p.id === zoomId) : undefined;
  const zoomFrame = zoomId ? frameOf(zoomId) : null;

  return (
    <div
      data-pip-glass={glass ? "" : undefined}
      className={`flex h-screen flex-col gap-2 overflow-y-auto p-2 ${glass ? "ui-glass" : "bg-white dark:bg-neutral-950"}`}
    >
      {/* 창이 좁으면 두 카드가 위아래로 쌓인다. */}
      <div className="flex shrink-0 flex-wrap items-stretch gap-2">
        <PipTimer timer={timer} />
        <PipChars chars={chars} />
      </div>

      <div className="flex shrink-0 items-center gap-1.5 text-xs">
        <span className="mr-auto font-semibold text-neutral-900 dark:text-white">{t("online", { count: connected.length })}</span>
        <button
          type="button"
          aria-pressed={chatOpen}
          onClick={() => setChatOpen((open) => !open)}
          className={`${PILL} ${chatOpen ? "bg-neutral-100 text-neutral-900 dark:bg-neutral-800 dark:text-white" : "text-neutral-600 dark:text-neutral-300"}`}
        >
          💬 {t("chat")}
        </button>
        <button
          type="button"
          aria-pressed={isSharing}
          onClick={async () => {
            setShareBlocked(false);
            if ((await onToggleShare(win)) === "blocked") setShareBlocked(true);
          }}
          className={`${PILL} ${isSharing ? "text-[#c17b7b]" : "text-neutral-600 dark:text-neutral-300"}`}
        >
          {isSharing ? "●" : "📷"} {isSharing ? t("shareStop") : t("shareStart")}
        </button>
      </div>
      {shareBlocked && <p className="shrink-0 text-[11px] text-red-500">{t("shareBlocked")}</p>}

      {/* 참여자만 따로 밀어 본다(채팅이 열려도 아래에 늘 보이게). 창을 넓히면 한 줄에 더 많이 들어간다. */}
      <div className="grid min-h-24 flex-1 grid-cols-[repeat(auto-fill,minmax(112px,1fr))] content-start gap-1.5 overflow-y-auto p-0.5">
        {shown.map((p) => {
          const bg = workStatusBg(p.workStatus);
          const src = characterSrc(p.characterId);
          const frame = frameOf(p.id);
          const bubble = hiddenIds.includes(p.id) ? undefined : bubbles[p.id];
          const bubbleColor = bubble ? chatBubbleClass(bubble.color, Boolean(p.isSelf)) : "";
          const count = p.recordsVisible
            ? `${p.accumulatedChars.toLocaleString()}${p.position === "webtoon" ? tCommon("cutUnit") : tCommon("charUnit")}`
            : tCommon("recordsPrivate");
          const picture = (
            <span
              className={`relative block aspect-[4/3] w-full overflow-hidden rounded-md ${frame ? "bg-neutral-800" : "bg-neutral-50"}`}
            >
              {frame ? (
                // 방 화면과 같은 저해상도 모자이크 화면.
                // eslint-disable-next-line @next/next/no-img-element
                <img src={frame} alt="" className="h-full w-full object-contain" style={{ imageRendering: "pixelated" }} />
              ) : (
                src && <Image src={src} alt="" fill sizes="160px" loading="eager" className="object-cover" />
              )}
              <span className="absolute left-0.5 top-0.5 rounded-full bg-white/90 p-px">
                <PomodoroDonut progress={p.elapsedFraction} color={PHASE_COLOR[p.phase]} size={20} strokeWidth={4} />
              </span>
              {p.isOwner && <span className="absolute right-1 top-0.5 text-[11px] text-[#F2B705]">♛</span>}
              {p.isSelf && <span className="absolute bottom-0.5 right-1 text-[11px] text-neutral-500">✎</span>}
            </span>
          );
          return (
            <div
              key={p.id}
              data-pip-card=""
              data-self={p.isSelf ? "" : undefined}
              data-tint={bg ? "" : undefined}
              style={bg ? ({ backgroundColor: bg, "--tint": bg } as React.CSSProperties) : undefined}
              className={`relative flex min-w-0 flex-col gap-1 rounded-sm border p-1.5 ${
                p.isSelf ? "border-neutral-900 dark:border-white" : "border-neutral-200 dark:border-neutral-700"
              } ${bg ? "" : "bg-white dark:bg-neutral-900"}`}
            >
              {p.isSelf ? (
                <WorkStatusPicker
                  current={p.workStatus}
                  onChange={onChangeWorkStatus}
                  position={chars.position}
                  trigger={picture}
                  triggerLabel={t("changeStatus")}
                />
              ) : frame ? (
                <button type="button" onClick={() => setZoomId(p.id)} aria-label={t("viewScreen")} title={t("viewScreen")}>
                  {picture}
                </button>
              ) : (
                picture
              )}
              <p className={`truncate text-[11px] font-medium ${bg ? "text-neutral-900" : "text-neutral-900 dark:text-white"}`}>
                {p.name}
                {p.isSelf ? ` (${tCommon("self")})` : ""}
              </p>
              <p className={`truncate text-[10px] ${bg ? "text-neutral-600" : "text-neutral-500 dark:text-neutral-400"}`}>
                {[p.workStatus, count].filter(Boolean).join(" · ")}
              </p>
              {bubble && (
                <span className="pointer-events-none absolute inset-x-0.5 top-0.5 z-[5] flex flex-col items-center drop-shadow-[0_4px_6px_rgb(0_0_0/0.4)]">
                  <span
                    data-pip-bubble=""
                    className={`max-w-full rounded-lg px-2 py-1 text-[11px] font-bold leading-snug ring-1 ring-black/10 dark:ring-white/25 ${bubbleColor}`}
                  >
                    {/* 줄 제한은 안쪽에 건다 — 여백이 있는 상자에 걸면 넷째 줄이 여백으로 비친다. */}
                    <span className="line-clamp-3 break-words">
                      {bubble.whisper ? "🤫 " : ""}
                      {bubble.text ?? t("photo")}
                    </span>
                  </span>
                  <span className={`-mt-1 h-2 w-2 rotate-45 ${bubbleColor}`} />
                </span>
              )}
            </div>
          );
        })}
      </div>

      {chatOpen && <div ref={onChatNode} className="h-[min(13rem,42vh)] min-h-36" />}

      {zoomed && zoomFrame && (
        <button
          type="button"
          onClick={() => setZoomId(null)}
          className="fixed inset-0 z-40 flex flex-col items-center justify-center gap-2 bg-black/90 p-2"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={zoomFrame} alt="" className="min-h-0 w-full flex-1 object-contain" style={{ imageRendering: "pixelated" }} />
          <span className="text-xs text-white">
            {zoomed.name} · ✕ {t("closeScreen")}
          </span>
        </button>
      )}
    </div>
  );
}
