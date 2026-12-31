"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { UI_STYLE_KEY, type UiStyle } from "@/lib/ui-style";

export function UiStyleSetting({ initialStyle }: { initialStyle: UiStyle }) {
  const t = useTranslations("me.uiStyle");
  const router = useRouter();
  const [style, setStyle] = useState(initialStyle);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const busy = saving || refreshing;

  async function choose(next: UiStyle) {
    if (next === style || busy) return;
    setSaving(true);
    setFailed(false);
    const { error } = await createClient().auth.updateUser({ data: { [UI_STYLE_KEY]: next } });
    setSaving(false);
    if (error) {
      setFailed(true);
      return;
    }
    setStyle(next);
    // 화면 스타일은 서버가 레이아웃에 그려 주므로 다시 받아온다.
    startRefresh(() => router.refresh());
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-neutral-400 p-4 dark:border-neutral-600">
      <div className="flex flex-col gap-1">
        <h3 className="text-sm font-semibold text-neutral-900 dark:text-white">{t("title")}</h3>
        <p className="text-xs text-neutral-500">{failed ? t("error") : t("hint")}</p>
      </div>
      <div data-liquid-slider="" className="flex gap-2">
        {(["default", "glass"] as const).map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={style === value}
            data-on={style === value || undefined}
            disabled={busy}
            onClick={() => choose(value)}
            className={`rounded-md border px-3 py-1.5 text-xs font-medium transition disabled:opacity-60 ${
              style === value
                ? "border-neutral-900 bg-neutral-900 text-white dark:border-white dark:bg-white dark:text-neutral-900"
                : "border-neutral-200 text-neutral-600 hover:bg-neutral-50 dark:border-neutral-700 dark:text-neutral-300 dark:hover:bg-neutral-800"
            }`}
          >
            {t(value)}
          </button>
        ))}
      </div>
    </div>
  );
}
