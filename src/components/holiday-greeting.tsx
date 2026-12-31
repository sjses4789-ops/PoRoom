"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import type { RankedValue, YearRecap } from "@/lib/holiday-recap";

const DISPLAY_MS = 5000;
// 탭을 켜둔 채 자정을 넘기는 사람에게도 새해 인사가 뜨도록 날짜를 다시 확인한다.
const CHECK_MS = 10_000;
const MAX_ATTEMPTS = 3;

type Greeting = "yearEnd" | "newYear";
type View = { kind: Greeting; signedIn: boolean; recap: YearRecap | null };

// 방문자 기기의 현지 날짜 기준(2026-12-31, 2027-01-01 ~ 01-03).
function greetingFor(now: Date): Greeting | null {
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  const day = now.getDate();
  if (year === 2026 && month === 12 && day === 31) return "yearEnd";
  if (year === 2027 && month === 1 && day <= 3) return "newYear";
  return null;
}

// 비로그인 방문자는 기기에 기록한다(로그인 회원은 계정에 기록 — /api/greeting).
const deviceKey = (kind: Greeting) => `poroom-greeting-${kind}-2026`;

function seenOnDevice(kind: Greeting): boolean {
  try {
    return localStorage.getItem(deviceKey(kind)) === "1";
  } catch {
    return false;
  }
}

function markSeen(view: View) {
  try {
    localStorage.setItem(deviceKey(view.kind), "1");
  } catch {}
  if (view.signedIn) {
    fetch("/api/greeting", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: view.kind }),
      keepalive: true,
    }).catch(() => {});
  }
}

export function HolidayGreeting() {
  const t = useTranslations("common.greeting");
  const [view, setView] = useState<View | null>(null);

  useEffect(() => {
    const done = new Set<Greeting>();
    let busy = false;
    let attempts = 0;
    let stopped = false;

    async function check() {
      // 화면에 보이지 않는 동안에는 띄우지 않는다 — 못 본 채 5초가 지나가지 않게.
      if (busy || document.visibilityState !== "visible") return;
      // 가입 절차 중에는 한 번뿐인 인사가 흘러가지 않도록 건너뛴다.
      if (/^\/(consent|onboarding)/.test(window.location.pathname)) return;
      const kind = greetingFor(new Date());
      if (!kind || done.has(kind)) return;

      busy = true;
      try {
        const res = await fetch(`/api/greeting?kind=${kind}`, { cache: "no-store" });
        if (!res.ok) throw new Error(String(res.status));
        const data = (await res.json()) as { signedIn: boolean; seen?: boolean; recap?: YearRecap | null };
        if (stopped || document.visibilityState !== "visible") return;
        done.add(kind);
        if (data.signedIn ? data.seen : seenOnDevice(kind)) return;
        const next = { kind, signedIn: data.signedIn, recap: data.recap ?? null };
        setView(next);
        markSeen(next);
      } catch {
        if (++attempts >= MAX_ATTEMPTS) done.add(kind);
      } finally {
        busy = false;
      }
    }

    const first = setTimeout(check, 0);
    const interval = setInterval(check, CHECK_MS);
    document.addEventListener("visibilitychange", check);
    return () => {
      stopped = true;
      clearTimeout(first);
      clearInterval(interval);
      document.removeEventListener("visibilitychange", check);
    };
  }, []);

  useEffect(() => {
    if (!view) return;
    const timer = setTimeout(() => setView(null), DISPLAY_MS);
    return () => clearTimeout(timer);
  }, [view]);

  if (!view) return null;

  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
      <div onClick={() => setView(null)} className="absolute inset-0 bg-black/30" />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="holiday-greeting-text"
        className="glass-pane relative max-h-full w-full max-w-sm overflow-y-auto px-6 py-7 text-center text-neutral-900 dark:text-white"
      >
        <p
          id="holiday-greeting-text"
          className="text-balance px-2 text-base font-semibold leading-relaxed [&:lang(ko)]:break-keep"
        >
          {t(view.kind)}
        </p>
        {view.kind === "yearEnd" && (
          <p className="mt-3 text-sm opacity-60 [&:lang(ko)]:break-keep">{t("yearEndSign")}</p>
        )}
        {view.recap && <Recap recap={view.recap} />}
        <button
          type="button"
          onClick={() => setView(null)}
          className="glass-capsule mt-5 px-7 py-2 text-sm font-semibold"
        >
          {t("close")}
        </button>
      </div>
    </div>
  );
}

function Recap({ recap }: { recap: YearRecap }) {
  const t = useTranslations("common.greeting");
  const locale = useLocale();
  const num = (n: number) => n.toLocaleString(locale);
  const duration = (totalMinutes: number) =>
    t("duration", { hours: num(Math.floor(totalMinutes / 60)), minutes: totalMinutes % 60 });
  const rank = (r: RankedValue) =>
    r.rank === null ? null : t("rank", { total: num(r.total), rank: num(r.rank) });

  const items: { label: string; value: string; note: string | null }[] = [
    { label: t("chars"), value: t("charsValue", { count: num(recap.chars.value) }), note: rank(recap.chars) },
    { label: t("focus"), value: duration(recap.focusMinutes.value), note: rank(recap.focusMinutes) },
    { label: t("siteTime"), value: duration(Math.floor(recap.siteSeconds / 60)), note: null },
    { label: t("days"), value: t("daysValue", { count: num(recap.recordedDays) }), note: null },
    {
      label: t("challenge"),
      value: t("scoreValue", { count: num(recap.challengeScore.value) }),
      note: rank(recap.challengeScore),
    },
    { label: t("typing"), value: t("cpmValue", { count: num(recap.typingCpm.value) }), note: rank(recap.typingCpm) },
  ];

  return (
    <div className="mt-5">
      <p className="text-xs font-semibold tracking-wide opacity-60">{t("recapTitle")}</p>
      <dl className="mt-2 grid grid-cols-2 gap-2">
        {items.map((item) => (
          <div key={item.label} className="glass-tile px-2 py-2.5">
            <dt className="text-[11px] opacity-60">{item.label}</dt>
            <dd className="mt-0.5 text-sm font-semibold tabular-nums">{item.value}</dd>
            {item.note && <dd className="mt-0.5 text-[11px] tabular-nums opacity-60">{item.note}</dd>}
          </div>
        ))}
      </dl>
    </div>
  );
}
