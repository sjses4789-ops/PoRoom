import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { ADSENSE_HOME_IS_INFO_BOARD, ADSENSE_REVIEW_MODE } from "@/lib/adsense-review-mode";
import { GUEST_BROWSING } from "@/lib/guest-mode";

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  // getClaims()는 액세스 토큰을 로컬에서 검증한다(만료됐으면 갱신). getUser()처럼 매 요청마다
  // 인증 서버 왕복을 기다리지 않아 모든 페이지 이동이 빨라진다. 로그인 여부 판단에만 쓰고,
  // 계정 정지 확인 같은 엄격한 확인은 레이아웃의 getUser()가 그대로 한다.
  const { data: claimsData } = await supabase.auth.getClaims();
  const user = claimsData?.claims?.sub ? { id: claimsData.claims.sub } : null;

  // "/"는 로그인 여부와 무관하게 항상 리다이렉트 없이 그대로 통과시킨다
  // (비로그인 방문자·구글 애드센스 크롤러도 리다이렉트 없이 콘텐츠와
  // 애드센스 스크립트를 바로 받아야 소유권 확인이 되기 때문) — 로그인
  // 여부에 따른 분기는 "/" 페이지 컴포넌트 자신이 처리한다.
  // 구글 서치 콘솔 소유권 확인용 HTML 파일(예: /google7ce16fc....html)은
  // public/ 아래 정적 파일로 서빙되지만, 로그인 안 한 구글 검증 봇이
  // 접근해야 하므로 로그인 리다이렉트 대상에서 제외한다.
  const isGoogleVerificationFile =
    /^\/google[a-z0-9]+\.html$/.test(request.nextUrl.pathname);

  // 홈페이지의 언어별 SEO 진입점(/en, /ja, /zh) — 실제로는 "/"와 같은
  // 페이지를 렌더링하지만, URL이 따로 있어야 구글이 언어별로 색인한다.
  const homeLocaleMatch = /^\/(en|ja|zh)$/.exec(request.nextUrl.pathname);
  // 영어·일본어 공개 정보 페이지(/en/guide, /ja/about, /en/faq ...) — 로그인 없이 읽히고, 언어는 URL로 정한다.
  const intlPageMatch = /^\/(en|ja)\/(guide|about|faq)(\/|$)/.exec(request.nextUrl.pathname);

  const isPublicRoute =
    request.nextUrl.pathname === "/" ||
    homeLocaleMatch !== null ||
    intlPageMatch !== null ||
    // 로그인 없이 (main) 레이아웃 헤더(테마 토글 등)를 재현해 실제
    // 배포 환경에서 테스트하기 위한 숨김 QA 페이지 — 어디에도 링크되지
    // 않고 robots.ts에서도 색인을 막아둔다.
    request.nextUrl.pathname.startsWith("/qa-x7f3") ||
    request.nextUrl.pathname.startsWith("/login") ||
    // 초대 링크 — 비로그인으로 열어도 페이지 안에서 로그인 안내 팝업을 띄운다.
    request.nextUrl.pathname.startsWith("/invite/") ||
    request.nextUrl.pathname.startsWith("/auth") ||
    request.nextUrl.pathname.startsWith("/privacy") ||
    request.nextUrl.pathname.startsWith("/terms") ||
    // 꼬바(GGobar) 소개 사이트(정적 HTML) — 누구나 열 수 있다.
    request.nextUrl.pathname.startsWith("/ggobar") ||
    // 로그인 없이 읽는 공개 정보 페이지(작가 가이드·서비스 소개·자주 묻는 질문)
    request.nextUrl.pathname.startsWith("/guide") ||
    request.nextUrl.pathname === "/about" ||
    request.nextUrl.pathname === "/faq" ||
    // 검색엔진 크롤러(구글봇 등)는 로그인 상태가 아니므로, 검색 최적화용
    // 파일들도 로그인 리다이렉트 대상에서 제외해야 한다.
    request.nextUrl.pathname === "/sitemap.xml" ||
    request.nextUrl.pathname === "/robots.txt" ||
    // 앱(PWA/구글 플레이 TWA) 설치에 필요한 파일들 — 설치 심사 봇과
    // 브라우저가 로그인 없이 받아야 한다.
    request.nextUrl.pathname === "/manifest.webmanifest" ||
    request.nextUrl.pathname === "/sw.js" ||
    request.nextUrl.pathname === "/offline" ||
    request.nextUrl.pathname.startsWith("/.well-known/") ||
    // 모바일 앱 전용 API — 로그인 리다이렉트(HTML) 대신 각 라우트가 직접 401을 돌려준다.
    request.nextUrl.pathname.startsWith("/api/app/") ||
    // Vercel Cron이 부르는 정기 작업 — 로그인 없이 오고, 자체 비밀값(CRON_SECRET)으로 확인한다.
    request.nextUrl.pathname.startsWith("/api/cron/") ||
    request.nextUrl.pathname.startsWith("/api/client-error") ||
    // 연말·새해 인사 — 비로그인 방문자도 부른다(라우트가 로그인 여부를 직접 확인).
    request.nextUrl.pathname === "/api/greeting" ||
    isGoogleVerificationFile;

  // ADSENSE_REVIEW_MODE 동안은 "/"와 같은 논리로, 로그인 리다이렉트를
  // 미들웨어 단에서 걸지 않고 각 페이지 컴포넌트가 스스로 판단하게
  // 맡긴다 — [포룸]·[피드]·[랭킹]·[휴식]·[도전] 목록은 로그인 없이도
  // 렌더링되도록 고쳐뒀고, [개인]·방 내부·도전 상세·피드백·관리자
  // 페이지는 각자 자기 안에서 여전히 로그인을 요구한다.
  if (!user && !isPublicRoute && !ADSENSE_REVIEW_MODE && !GUEST_BROWSING) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }

  if (user && request.nextUrl.pathname === "/login") {
    const url = request.nextUrl.clone();
    url.pathname = "/main";
    return NextResponse.redirect(url);
  }

  // 심사 기간: 비로그인 방문자가 "/"에 오면 정보 게시판을 보여준다(주소는 그대로).
  if (
    ADSENSE_REVIEW_MODE &&
    ADSENSE_HOME_IS_INFO_BOARD &&
    !user &&
    request.nextUrl.pathname === "/"
  ) {
    const url = request.nextUrl.clone();
    url.pathname = "/rest";
    url.search = "?tab=info";
    const rewritten = NextResponse.rewrite(url);
    supabaseResponse.cookies.getAll().forEach((cookie) => {
      rewritten.cookies.set(cookie);
    });
    return rewritten;
  }

  if (intlPageMatch) {
    // 같은 주소로 다시 쓰면서 언어 헤더만 실어 보낸다(루트 레이아웃의 html lang·메시지 언어가 URL을 따른다).
    const rewritten = NextResponse.rewrite(request.nextUrl.clone());
    rewritten.headers.set("x-poroom-locale", intlPageMatch[1]);
    supabaseResponse.cookies.getAll().forEach((cookie) => {
      rewritten.cookies.set(cookie);
    });
    return rewritten;
  }

  if (homeLocaleMatch) {
    const url = request.nextUrl.clone();
    url.pathname = "/";
    const rewritten = NextResponse.rewrite(url);
    rewritten.headers.set("x-poroom-locale", homeLocaleMatch[1]);
    supabaseResponse.cookies.getAll().forEach((cookie) => {
      rewritten.cookies.set(cookie);
    });
    return rewritten;
  }

  return supabaseResponse;
}
