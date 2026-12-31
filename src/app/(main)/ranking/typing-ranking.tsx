"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { RANK_STYLE } from "@/lib/rank-style";
import { RankExpandToggle } from "./rank-expand-toggle";
import { PositionToggle } from "./position-toggle";

export type TypingRankingRow = {
  rank: number;
  userId: string;
  name: string;
  cpm: number;
};

const VISIBLE_LIMIT = 10;

export function TypingRanking({
  rows: totalRows,
  monthRows,
  userPositions,
  defaultPosition,
}: {
  rows: TypingRankingRow[];
  /** 이번 달 안에 낸 최고 속도 기준 순위. */
  monthRows: TypingRankingRow[];
  userPositions: Record<string, "novelist" | "webtoon">;
  defaultPosition: "novelist" | "webtoon";
}) {
  const t = useTranslations("ranking.typingRanking");
  const [expanded, setExpanded] = useState(false);
  const [position, setPosition] = useState(defaultPosition);
  const [period, setPeriod] = useState<"month" | "total">("month");
  const allRows = period === "month" ? monthRows : totalRows;
  const rows = useMemo(
    () =>
      allRows
        .filter((r) => (userPositions[r.userId] ?? "novelist") === position)
        .map((r, i) => ({ ...r, rank: i + 1 })),
    [allRows, userPositions, position]
  );
  const visibleRows = expanded ? rows : rows.slice(0, VISIBLE_LIMIT);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-100 pb-2">
        <span className="px-1 text-sm font-medium text-neutral-900 dark:text-white">
          {t("heading")}
        </span>
        <div className="flex items-center gap-2">
          {/* 월별(이번 달) / 총합(전체 기간) */}
          <div role="tablist" data-liquid-slider="" className="flex overflow-hidden rounded-full border border-neutral-300 text-[11px] font-medium dark:border-neutral-600">
            {(["month", "total"] as const).map((p) => (
              <button
                key={p}
                type="button"
                role="tab"
                data-on={period === p || undefined}
                aria-selected={period === p}
                onClick={() => {
                  setPeriod(p);
                  setExpanded(false);
                }}
                className={`px-2.5 py-0.5 transition ${
                  period === p
                    ? "bg-neutral-900 text-white dark:bg-white dark:text-neutral-900"
                    : "text-neutral-500 hover:bg-neutral-50 dark:text-neutral-400 dark:hover:bg-neutral-800"
                }`}
              >
                {t(p === "month" ? "periodMonth" : "periodTotal")}
              </button>
            ))}
          </div>
          <PositionToggle value={position} onChange={setPosition} />
        </div>
      </div>

      {rows.length === 0 ? (
        <p className="text-xs text-neutral-400">{period === "month" ? t("emptyMonth") : t("empty")}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[240px] text-left text-sm">
            <thead>
              <tr className="text-xs text-neutral-400">
                <th className="w-14 py-2 font-medium">{t("colRank")}</th>
                <th className="py-2 font-medium">{t("colName")}</th>
                <th className="py-2 text-right font-medium">{t("colCpm")}</th>
              </tr>
            </thead>
            <tbody>
              {visibleRows.map((r) => {
                const style = RANK_STYLE[r.rank];
                return (
                  <tr
                    key={r.userId}
                    className={`border-t border-neutral-100 ${style?.row ?? ""}`}
                  >
                    <td className="py-2.5">
                      <span
                        className={`inline-flex items-center gap-1 ${style?.rankText ?? "text-neutral-500"}`}
                      >
                        {style?.icon && <span aria-hidden>{style.icon}</span>}
                        {r.rank}
                      </span>
                    </td>
                    <td className={`py-2.5 font-medium ${style?.nameText ?? "text-neutral-900 dark:text-white"}`}>
                      {r.name}
                    </td>
                    <td className="py-2.5 text-right text-neutral-600 dark:text-neutral-300">
                      {t("cpmSuffix", { count: r.cpm })}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {rows.length > VISIBLE_LIMIT && (
        <RankExpandToggle expanded={expanded} onToggle={() => setExpanded((v) => !v)} />
      )}
    </div>
  );
}
