import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { UsageGuideFooterLink } from "./usage-guide";

export async function SiteFooter() {
  const t = await getTranslations("layout.footer");
  return (
    <footer className="mt-10 border-t border-neutral-100 px-4 py-8 text-xs text-neutral-400 sm:px-6 md:px-8 dark:border-neutral-800 dark:text-neutral-500">
      <div className="mx-auto flex max-w-5xl flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-neutral-500 dark:text-neutral-400">{t("tagline")}</p>
          <div className="flex flex-wrap items-center gap-3 text-sm text-neutral-500 dark:text-neutral-400">
            <span className="shrink-0 whitespace-nowrap text-xs text-neutral-400 dark:text-neutral-500">
              {t("writingAppHint")}
            </span>
            <a
              href="https://pomowriter.oopy.io/"
              target="_blank"
              rel="noopener noreferrer"
              className="shrink-0 rounded-md border border-stone-300 bg-stone-100 px-2.5 py-1 text-xs font-bold text-stone-700 transition hover:bg-stone-200"
            >
              PomoWriter
            </a>
            <span className="shrink-0 whitespace-nowrap text-xs text-neutral-400 dark:text-neutral-500">
              {t("writingFriend")}
            </span>
            {/* 정적 HTML 사이트라 next/link가 아니라 일반 링크로 이동한다. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a
              href="/ggobar"
              className="shrink-0 rounded-md border border-stone-300 bg-stone-100 px-2.5 py-1 text-xs font-bold text-stone-700 transition hover:bg-stone-200"
            >
              꼬바(GGobar)
            </a>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span>MADE BY. GGOZIL</span>
          <span aria-hidden>·</span>
          <a
            href="https://pomowriter.oopy.io/"
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-neutral-600 hover:underline dark:hover:text-neutral-300"
          >
            {t("writingApp")}
          </a>
          <span aria-hidden>·</span>
          {/* 정적 HTML 사이트라 next/link가 아니라 일반 링크로 이동한다. */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href="/ggobar" className="hover:text-neutral-600 hover:underline dark:hover:text-neutral-300">
            {t("writingFriend")} - 꼬바(GGobar)
          </a>
          <span aria-hidden>·</span>
          {/* 누르면 [포룸]·[방]·[피드]·[도전]·[랭킹]·[휴식] 사용 방법 안내창이 뜬다. */}
          <UsageGuideFooterLink
            label={t("usageGuide")}
            className="hover:text-neutral-600 hover:underline dark:hover:text-neutral-300"
          />
          <span aria-hidden>·</span>
          <Link
            href="/about"
            className="hover:text-neutral-600 hover:underline dark:hover:text-neutral-300"
          >
            {t("about")}
          </Link>
          <span aria-hidden>·</span>
          <Link
            href="/faq"
            className="hover:text-neutral-600 hover:underline dark:hover:text-neutral-300"
          >
            {t("faq")}
          </Link>
          <span aria-hidden>·</span>
          <Link
            href="/feedback"
            className="hover:text-neutral-600 hover:underline dark:hover:text-neutral-300"
          >
            {t("feedback")}
          </Link>
          <span aria-hidden>·</span>
          <Link
            href="/terms"
            className="hover:text-neutral-600 hover:underline dark:hover:text-neutral-300"
          >
            {t("terms")}
          </Link>
          <span aria-hidden>·</span>
          <Link
            href="/privacy"
            className="hover:text-neutral-600 hover:underline dark:hover:text-neutral-300"
          >
            {t("privacy")}
          </Link>
        </div>
        <p className="text-neutral-300 dark:text-neutral-600">
          {t("copyright", { year: new Date().getFullYear() })}
        </p>
      </div>
    </footer>
  );
}
