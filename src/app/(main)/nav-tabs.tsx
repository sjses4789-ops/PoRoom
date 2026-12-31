"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { LanguageSwitcher } from "./language-switcher";

const TAB_HREFS = ["/main", "/feed", "/compete", "/ranking", "/rest"] as const;
const TAB_KEYS: Record<
  (typeof TAB_HREFS)[number],
  "main" | "feed" | "compete" | "ranking" | "rest"
> = {
  "/main": "main",
  "/feed": "feed",
  "/compete": "compete",
  "/ranking": "ranking",
  "/rest": "rest",
};

export default function NavTabs() {
  const pathname = usePathname();
  const t = useTranslations("nav");

  // 누른 메뉴를 곧바로 선택 표시한다 — 서버에서 새 화면이 오기를 기다리면 유리 렌즈가 갈 자리를 못 찾는다.
  const [pending, setPending] = useState<{ from: string; to: string } | null>(null);
  if (pending && pending.from !== pathname) setPending(null);
  const current = pending?.from === pathname ? pending.to : pathname;

  return (
    <nav data-liquid-slider="" className="flex flex-wrap items-center gap-x-1 gap-y-1.5 whitespace-nowrap">
      {TAB_HREFS.map((href) => {
        const active = current.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            data-on={active || undefined}
            aria-current={active ? "page" : undefined}
            onNavigate={() => setPending({ from: pathname, to: href })}
            className={`shrink-0 rounded-md px-2 sm:px-3 py-1.5 text-sm font-medium transition ${
              active
                ? "bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900"
                : "text-neutral-500 hover:bg-neutral-100 dark:text-neutral-400 dark:hover:bg-neutral-800"
            }`}
          >
            {t(TAB_KEYS[href])}
          </Link>
        );
      })}
      <LanguageSwitcher />
    </nav>
  );
}
