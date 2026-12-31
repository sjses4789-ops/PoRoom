import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { ADSENSE_REVIEW_MODE, TIER_BADGE_VISIBLE } from "@/lib/adsense-review-mode";
import { isAppRequest } from "@/lib/app-mode";
import NavTabs from "./nav-tabs";
import { ThemeToggle } from "./theme-toggle";
import LogoutButton from "./logout-button";
import { NotesInbox } from "./notes-inbox";
import { NotificationsBell } from "./notifications-bell";
import { SiteFooter } from "./site-footer";
import { PomodoroProvider } from "./pomodoro-context";
import { GUEST_BROWSING } from "@/lib/guest-mode";
import { LoginGateProvider } from "@/components/login-gate";
import { PomodoroMiniWidget } from "./pomodoro-mini-widget";
import { PomodoroAwayKeeper } from "./pomodoro-away-keeper";
import { SiteTimeTracker } from "./site-time-tracker";
import { TimezoneSync } from "./timezone-sync";
import { TierBadgeButton } from "./tier-badge-button";
import { GlassLight } from "./glass-light";
import { uiStyleOf } from "@/lib/ui-style";
import "./glass.css";

export default async function MainLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();
  const tLogin = await getTranslations("login");
  const tLayout = await getTranslations("layout");
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // ADSENSE_REVIEW_MODE 동안은 비로그인 방문자도 이 레이아웃을 그대로
  // 통과시킨다(아래에서 profile이 없는 게스트로 렌더링됨) — 심사가
  // 끝나면 이 값을 false로 돌려서 원래대로(로그인 필수) 복구한다.
  if (!user && !ADSENSE_REVIEW_MODE && !GUEST_BROWSING) {
    redirect("/login");
  }

  // 개인 페이지에서 리퀴드 글래스를 고른 회원만 적용한다(비로그인은 항상 기본).
  const glass = uiStyleOf(user?.user_metadata) === "glass";

  // 모바일 앱(WebView)에서는 하단 탭 바가 네비게이션을 대신하므로 웹의 상단
  // 헤더와 푸터를 숨긴다.
  const inApp = await isAppRequest();

  const { data: profile } = user
    ? await supabase
        .from("users")
        .select("name,is_banned,is_premium,position")
        .eq("id", user.id)
        .maybeSingle<{
          name: string | null;
          is_banned: boolean;
          is_premium: boolean;
          position: string | null;
        }>()
    : { data: null };

  if (user) {
    // 서비스 키 없이 관리자 플래그(users.is_banned)만으로 계정을 막는
    // 방식이라, 매 요청마다 여기서 확인해서 걸리면 세션을 끊는다 —
    // 그래야 다시 로그인해도 곧바로 다시 튕겨나간다.
    if (profile?.is_banned) {
      await supabase.auth.signOut();
      redirect("/login?banned=1");
    }

    // 기존 사용자는 마이그레이션에서 position이 이미 채워져 있으니
    // 여기 걸리지 않는다 — 닉네임과 직업을 아직 안 고른(=처음 가입한)
    // 사용자만 온보딩으로 보낸다.
    if (!profile?.name || !profile?.position) {
      redirect("/onboarding");
    }
  }

  return (
    <PomodoroProvider>
    <LoginGateProvider isGuest={!user}>
    <div className={`flex min-h-screen flex-col bg-white dark:bg-neutral-950 ${glass ? "ui-glass" : ""}`}>
      {glass && <GlassLight />}
      {!inApp && (
      <header className="flex flex-col gap-3 border-b border-neutral-100 px-4 py-3 sm:px-6 md:flex-row md:items-center md:justify-between md:px-8 md:py-4 dark:border-neutral-800">
        <div className="flex items-center justify-between gap-4 md:justify-start md:gap-8">
          <div className="flex shrink-0 flex-col items-center gap-0.5">
            <Link href="/main" className="flex items-center gap-2">
              <Image src="/poroom-icon.png" alt="" width={24} height={24} />
              <span className="text-sm font-semibold tracking-tight text-neutral-900 dark:text-white">
                PoRoom
              </span>
            </Link>
            {/* 베타 서비스 표시 — 마우스를 올리면 안내 문구가 보인다(홈페이지의 BETA 배지와 같은 모양). */}
            <div className="flex items-center gap-1.5">
              <span
                title={tLogin("landing.betaNotice")}
                className="cursor-default rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold leading-none tracking-wide text-amber-700 dark:bg-amber-950 dark:text-amber-300"
              >
                BETA
              </span>
              <ThemeToggle />
            </div>
          </div>
          <div className="flex items-center gap-3 text-sm text-neutral-500 dark:text-neutral-400 md:hidden">
            {profile ? (
              <>
                {TIER_BADGE_VISIBLE && <TierBadgeButton isPremium={profile.is_premium} />}
                {user && (
                  // 아이콘 버튼에 자체 여백이 있어 간격은 좁게 둔다.
                  <div className="flex items-center gap-0.5">
                    <NotificationsBell userId={user.id} />
                    <NotesInbox userId={user.id} />
                  </div>
                )}
                <Link
                  href="/me"
                  className="max-w-[100px] truncate font-bold text-neutral-900 hover:underline dark:text-white"
                >
                  {profile.name}
                </Link>
                <LogoutButton />
              </>
            ) : (
              <Link
                href="/login"
                className="font-bold text-neutral-900 hover:underline dark:text-white"
              >
                {tLayout("loginLink")}
              </Link>
            )}
          </div>
        </div>
        {/* 가로 스크롤 상자로 두면 버튼에 올릴 때의 부푸는 움직임 때문에 스크롤바가 생긴다 — 좁으면 줄을 바꾼다. */}
        <div className="min-w-0 md:flex-1">
          <NavTabs />
        </div>
        <div className="hidden shrink-0 items-center gap-3 text-sm text-neutral-500 dark:text-neutral-400 md:flex">
          {profile ? (
            <>
              {TIER_BADGE_VISIBLE && <TierBadgeButton isPremium={profile.is_premium} />}
              {user && (
                // 아이콘 버튼에 자체 여백이 있어 간격은 좁게 둔다.
                <div className="flex items-center gap-0.5">
                  <NotificationsBell userId={user.id} />
                  <NotesInbox userId={user.id} />
                </div>
              )}
              <Link
                href="/me"
                className="max-w-[160px] truncate font-bold text-neutral-900 hover:underline dark:text-white"
              >
                {profile.name}
              </Link>
              <LogoutButton />
            </>
          ) : (
            <Link
              href="/login"
              className="font-bold text-neutral-900 hover:underline dark:text-white"
            >
              {tLayout("loginLink")}
            </Link>
          )}
        </div>
      </header>
      )}
      <main className="flex-1 px-4 py-6 sm:px-6 md:px-8 md:py-8">{children}</main>
      {!inApp && <SiteFooter />}
      <PomodoroMiniWidget />
      <PomodoroAwayKeeper />
      <SiteTimeTracker />
      <TimezoneSync />
    </div>
    </LoginGateProvider>
    </PomodoroProvider>
  );
}
