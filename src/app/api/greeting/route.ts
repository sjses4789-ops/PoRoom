import { createClient } from "@/lib/supabase/server";
import { loadYearRecap } from "@/lib/holiday-recap";

// 연말·새해 인사 팝업을 계정마다 한 번만 보여 주기 위한 API. 본 적이 있는지는 계정(auth)
// 메타데이터에 남긴다 — 다른 기기·브라우저에서 로그인해도 다시 뜨지 않는다.
const KINDS = ["yearEnd", "newYear"] as const;
type Kind = (typeof KINDS)[number];

function isKind(value: unknown): value is Kind {
  return KINDS.includes(value as Kind);
}

const seenKey = (kind: Kind) => `poroom_greeting_${kind}_2026`;

export async function GET(request: Request) {
  const kind = new URL(request.url).searchParams.get("kind");
  if (!isKind(kind)) return Response.json({ error: "bad kind" }, { status: 400 });

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return Response.json({ signedIn: false });
  if (user.user_metadata?.[seenKey(kind)]) return Response.json({ signedIn: true, seen: true });

  // 발자취는 연말 인사에만 붙인다. 계산에 실패해도 인사는 보여 준다.
  const recap =
    kind === "yearEnd" ? await loadYearRecap(supabase, user.id).catch(() => null) : null;
  return Response.json({ signedIn: true, seen: false, recap });
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { kind?: unknown } | null;
  if (!isKind(body?.kind)) return Response.json({ error: "bad kind" }, { status: 400 });

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return Response.json({ ok: false }, { status: 401 });

  const { error } = await supabase.auth.updateUser({ data: { [seenKey(body.kind)]: true } });
  return Response.json({ ok: !error }, { status: error ? 500 : 200 });
}
