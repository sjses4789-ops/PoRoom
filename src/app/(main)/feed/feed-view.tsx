"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { useTranslations } from "next-intl";
import {
  createFeedPost,
  deleteFeedPost,
  getFeedPostById,
  toggleFeedReaction,
  type ReactionType,
  type PostType,
  type FeedPostMeta,
  type DuelOption,
  type ChallengeOption,
} from "@/lib/feed";
import { characterSrc } from "@/lib/characters";
import { useCelebrationToast } from "@/components/celebration-toast";
import { createClient } from "@/lib/supabase/client";
import { useLoginGate } from "@/components/login-gate";

export type { ReactionType, PostType, FeedPostMeta, DuelOption, ChallengeOption };

export type FeedPost = {
  id: string;
  postType: PostType;
  authorId: string;
  authorName: string;
  characterId: string | null;
  // '작업' 카테고리 배지가 글자수/컷수 중 어느 단위로 보일지는 글쓴이
  // 본인의 직업을 따른다(보는 사람 기준이 아니다).
  authorPosition: "novelist" | "webtoon";
  mood: string;
  focusMinutes: number;
  chars: number;
  meta: FeedPostMeta;
  createdAt: string;
  createdAtLabel: string;
  reactions: Record<ReactionType, { count: number; selfActive: boolean }>;
};

const REACTION_EMOJI: Record<ReactionType, string> = {
  heart: "❤️",
  clap: "👏",
  fire: "🔥",
};

type CategoryFilter = PostType | "all";

const CATEGORY_ICON: Record<CategoryFilter, string> = {
  all: "🗂️",
  write: "✍️",
  duel: "⚔️",
  challenge: "🏆",
  submission: "📮",
  contest: "🏅",
};

const CATEGORIES: CategoryFilter[] = ["all", "write", "duel", "challenge", "submission", "contest"];

const PASTEL_COLORS = [
  "#FBE7E9", "#FCE8DC", "#FBF3D3", "#EAF4D8", "#DCF2E6",
  "#D9F0F4", "#DCEBFB", "#E6E2FB", "#F3E3FA", "#FCE3EE",
  "#F5DEDE", "#FAE9D8", "#FBF4CE", "#E3F1DB", "#D8F0E6",
  "#D6EAF7", "#E2E7FC", "#EFE1FA", "#FAE6F1", "#FBDDE4",
];

// PASTEL_COLORS와 같은 순서 — 다크 테마에서는 옅은 파스텔이 흰 바탕에
// 30% 투명도로 얹히던 걸 걷어내고, 같은 색조의 어두운 톤을 직접 쓴다
// ([도전] 챌린지 카드의 라이트/다크 톤 쌍과 같은 접근). Tailwind가 CSS를
// 생성하려면 클래스 이름이 소스에 리터럴로 있어야 해서 통째로 적어둔다.
const PASTEL_CARD_CLASS: Record<string, string> = {
  "#FBE7E9": "bg-[#FBE7E9] dark:bg-[#3a2224]",
  "#FCE8DC": "bg-[#FCE8DC] dark:bg-[#3a2a1e]",
  "#FBF3D3": "bg-[#FBF3D3] dark:bg-[#332e14]",
  "#EAF4D8": "bg-[#EAF4D8] dark:bg-[#232a18]",
  "#DCF2E6": "bg-[#DCF2E6] dark:bg-[#16281f]",
  "#D9F0F4": "bg-[#D9F0F4] dark:bg-[#142a2c]",
  "#DCEBFB": "bg-[#DCEBFB] dark:bg-[#16232f]",
  "#E6E2FB": "bg-[#E6E2FB] dark:bg-[#211f30]",
  "#F3E3FA": "bg-[#F3E3FA] dark:bg-[#2c2030]",
  "#FCE3EE": "bg-[#FCE3EE] dark:bg-[#331f28]",
  "#F5DEDE": "bg-[#F5DEDE] dark:bg-[#332323]",
  "#FAE9D8": "bg-[#FAE9D8] dark:bg-[#33291b]",
  "#FBF4CE": "bg-[#FBF4CE] dark:bg-[#332f16]",
  "#E3F1DB": "bg-[#E3F1DB] dark:bg-[#212b1a]",
  "#D8F0E6": "bg-[#D8F0E6] dark:bg-[#142a20]",
  "#D6EAF7": "bg-[#D6EAF7] dark:bg-[#14242f]",
  "#E2E7FC": "bg-[#E2E7FC] dark:bg-[#1e2030]",
  "#EFE1FA": "bg-[#EFE1FA] dark:bg-[#2a2032]",
  "#FAE6F1": "bg-[#FAE6F1] dark:bg-[#32212a]",
  "#FBDDE4": "bg-[#FBDDE4] dark:bg-[#331f26]",
};

function pastelCardClass(hex: string) {
  return PASTEL_CARD_CLASS[hex] ?? "bg-white dark:bg-neutral-900";
}

function Avatar({ characterId, size = 40 }: { characterId: string | null; size?: number }) {
  const src = characterSrc(characterId);
  return (
    <div
      className="flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-neutral-200 bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-800"
      style={{ width: size, height: size }}
    >
      {src ? (
        <Image src={src} alt="" width={size} height={size} className="h-full w-full object-cover" />
      ) : (
        <span style={{ fontSize: size * 0.5 }}>🙂</span>
      )}
    </div>
  );
}

const BADGE_TEXT = "text-[13px]";

function PostBadges({ post, t }: { post: FeedPost; t: ReturnType<typeof useTranslations> }) {
  if (post.postType === "write") {
    if (post.focusMinutes <= 0 && post.chars <= 0) return null;
    const isWebtoon = post.authorPosition === "webtoon";
    return (
      <div className="mt-2 flex flex-wrap gap-1.5">
        {post.focusMinutes > 0 && (
          <span className={`rounded-full bg-neutral-100 px-2.5 py-1 ${BADGE_TEXT} font-medium text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300`}>
            ⏱ {post.focusMinutes}
            {t("minuteUnit")}
          </span>
        )}
        {post.chars > 0 && (
          <span className={`rounded-full bg-neutral-100 px-2.5 py-1 ${BADGE_TEXT} font-medium text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300`}>
            {isWebtoon ? "🎨" : "✍️"} {post.chars.toLocaleString()}
            {isWebtoon ? t("cutUnit") : t("charUnit")}
          </span>
        )}
      </div>
    );
  }

  if (post.postType === "submission") {
    return (
      <div className="mt-2 flex flex-wrap gap-1.5">
        <span className={`rounded-full bg-sky-50 px-2.5 py-1 ${BADGE_TEXT} font-medium text-sky-700 dark:bg-sky-950 dark:text-sky-300`}>
          📮 {post.meta.genre} · {t("publisherCountLabel", { count: post.meta.publisherCount ?? 0 })}
        </span>
      </div>
    );
  }

  if (post.postType === "contest") {
    const mode = post.meta.contestMode ?? "chars";
    const detail =
      mode === "complete"
        ? post.meta.contestComplete
          ? t("contestCompleteLabel")
          : t("contestNotCompleteLabel")
        : mode === "round"
          ? `${(post.meta.contestRound ?? 0).toLocaleString()}${t("contestRoundUnit")}`
          : mode === "cuts"
            ? `${(post.meta.contestChars ?? 0).toLocaleString()}${t("cutUnit")}`
            : `${(post.meta.contestChars ?? 0).toLocaleString()}${t("charUnit")}`;
    return (
      <div className="mt-2 flex flex-wrap gap-1.5">
        <span className={`rounded-full bg-amber-50 px-2.5 py-1 ${BADGE_TEXT} font-medium text-amber-700 dark:bg-amber-950 dark:text-amber-300`}>
          🏅 {post.meta.contestName} · {detail}
        </span>
      </div>
    );
  }

  if (post.postType === "duel") {
    const result = post.meta.result;
    const style =
      result === "win"
        ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
        : result === "draw"
          ? "bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300"
          : "bg-rose-50 text-rose-600 dark:bg-rose-950 dark:text-rose-300";
    // 예전 글은 등수 정보가 없을 수 있다(이 기능 추가 전에 작성됨).
    const rank = post.meta.rank;
    const participantCount = post.meta.participantCount;
    return (
      <div className="mt-2 flex flex-wrap gap-1.5">
        <span className={`rounded-full px-2.5 py-1 ${BADGE_TEXT} font-medium ${style}`}>
          ⚔️ {post.meta.challengeTitle} · {t(`duelResult.${result}`)}
          {rank != null &&
            participantCount != null &&
            ` · ${t("duelRank", { rank, total: participantCount })}`}
        </span>
      </div>
    );
  }

  if (post.postType === "challenge") {
    const achieved = post.meta.achieved;

    // 초단 완고는 "달성/미달성" 대신 사용자가 요청한 전용 문구·색으로 표시.
    if (post.meta.kind === "monthly_draft") {
      const style = achieved
        ? "bg-pink-100 text-pink-700 dark:bg-pink-900/40 dark:text-pink-300"
        : "bg-sky-100 text-sky-700 dark:bg-sky-900/40 dark:text-sky-300";
      return (
        <div className="mt-2 flex flex-wrap gap-1.5">
          <span className={`rounded-full px-2.5 py-1 ${BADGE_TEXT} font-medium ${style}`}>
            {achieved ? t("draftDoneYes") : t("draftDoneNo")}
          </span>
        </div>
      );
    }

    const style = achieved
      ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
      : "bg-neutral-100 text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400";
    return (
      <div className="mt-2 flex flex-wrap gap-1.5">
        <span className={`rounded-full px-2.5 py-1 ${BADGE_TEXT} font-medium ${style}`}>
          🏆 {post.meta.challengeTitle} · {achieved ? t("achieved") : t("notAchieved")}
        </span>
        {post.chars > 0 && (
          <span className={`rounded-full bg-neutral-100 px-2.5 py-1 ${BADGE_TEXT} font-medium text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300`}>
            ✍️ {post.chars.toLocaleString()}
            {t("charUnit")}
          </span>
        )}
      </div>
    );
  }

  return null;
}

export function FeedView({
  selfId,
  selfName,
  selfCharacterId,
  selfPosition,
  todayFocusMinutes,
  todayChars,
  duelOptions,
  challengeOptions,
  initialPosts,
}: {
  // 애드센스 심사 기간 동안 비로그인 방문자도 이 페이지를 볼 수 있게
  // 열어뒀다 — selfId가 없으면 글쓰기/반응 등 쓰기 동작은 서버 액션이
  // "로그인이 필요합니다" 에러를 그대로 돌려주고(이미 처리돼 있음), 이
  // 컴포넌트는 "내 글"/"내 반응" 비교가 전부 false가 되는 것으로 자연히
  // 게스트 모드가 된다.
  selfId: string | null;
  selfName: string;
  selfCharacterId: string | null;
  selfPosition: "novelist" | "webtoon";
  todayFocusMinutes: number;
  todayChars: number;
  duelOptions: DuelOption[];
  challengeOptions: ChallengeOption[];
  initialPosts: FeedPost[];
}) {
  const t = useTranslations("feed.view");
  const { toast: celebrationToast, celebrate } = useCelebrationToast();
  const gate = useLoginGate();
  const [posts, setPosts] = useState<FeedPost[]>(initialPosts);
  const [category, setCategory] = useState<CategoryFilter>("all");
  const [mood, setMood] = useState("");
  const [publisherCount, setPublisherCount] = useState("");
  const [genre, setGenre] = useState("");
  const [contestName, setContestName] = useState("");
  // 웹소설 작가는 '공모전 글자수', 웹툰 작가는 '공모전 컷 수'가 기본
  // 선택되도록 한다.
  const [contestMode, setContestMode] = useState<"chars" | "cuts" | "complete" | "round">(
    selfPosition === "webtoon" ? "cuts" : "chars"
  );
  const [contestChars, setContestChars] = useState("");
  const [contestComplete, setContestComplete] = useState(false);
  const [contestRound, setContestRound] = useState("");
  const [duelId, setDuelId] = useState("");
  const [challengeId, setChallengeId] = useState("");
  const [draftDone, setDraftDone] = useState(false);
  const [bgColor, setBgColor] = useState<string | null>(null);
  const [colorPickerOpen, setColorPickerOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 채팅과 동일한 이유로 postgres_changes 대신 Broadcast를 쓴다 — 새 글이
  // 올라오거나 삭제됐을 때, 페이지에 머무는 다른 사용자에게도(카테고리를
  // 눌러 필터만 바꿔도 새로고침 없이) 곧바로 반영되게 한다. DB
  // 저장/삭제 자체는 서버 액션이 그대로 처리하고, 이 채널은 이미 완료된
  // 결과를 실어 나르기만 한다.
  const channelRef = useRef<ReturnType<ReturnType<typeof createClient>["channel"]> | null>(null);
  const postsRef = useRef(posts);
  useEffect(() => {
    postsRef.current = posts;
  }, [posts]);

  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel("feed:global")
      // 이 채널은 누구나 신호를 보낼 수 있어 내용을 믿을 수 없다 — 신호에는 글 id만 싣고, 받는 쪽이 DB에서 그
      // 글을 직접 읽어 온 결과만 화면에 반영한다(가짜 글을 끼워 넣거나 남의 글을 지운 것처럼 보이게 하는 것을 막는다).
      .on("broadcast", { event: "new-post" }, async ({ payload }) => {
        const id = (payload as { id?: unknown } | null)?.id;
        if (typeof id !== "string" || postsRef.current.some((p) => p.id === id)) return;
        const post = await getFeedPostById(id);
        if (!post) return;
        setPosts((prev) => (prev.some((p) => p.id === post.id) ? prev : [post, ...prev]));
      })
      .on("broadcast", { event: "delete-post" }, async ({ payload }) => {
        const id = (payload as { id?: unknown } | null)?.id;
        if (typeof id !== "string") return;
        const post = await getFeedPostById(id);
        if (!post) setPosts((prev) => prev.filter((p) => p.id !== id));
      })
      .subscribe();
    channelRef.current = channel;

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  const resetComposer = () => {
    setMood("");
    setPublisherCount("");
    setGenre("");
    setContestName("");
    setContestMode(selfPosition === "webtoon" ? "cuts" : "chars");
    setContestChars("");
    setContestComplete(false);
    setContestRound("");
    setDuelId("");
    setChallengeId("");
    setDraftDone(false);
    setBgColor(null);
    setColorPickerOpen(false);
  };

  const selectedChallengeKind = challengeOptions.find((c) => c.id === challengeId)?.kind ?? null;
  const visiblePosts = category === "all" ? posts : posts.filter((p) => p.postType === category);

  const canSubmit =
    category !== "all" &&
    mood.trim().length > 0 &&
    (category !== "duel" || duelId) &&
    (category !== "challenge" || challengeId) &&
    (category !== "submission" || genre.trim().length > 0) &&
    (category !== "contest" || contestName.trim().length > 0);

  const submit = async () => {
    // 비로그인(보기 전용)이면 글을 쓰지 않고 로그인 안내 팝업을 띄운다.
    if (!gate.requireLogin()) return;
    if (!canSubmit) return;
    setPending(true);
    setError(null);

    const result = await createFeedPost(
      category === "write"
        ? { postType: "write", mood }
        : category === "submission"
          ? { postType: "submission", mood, publisherCount: Number(publisherCount) || 0, genre }
          : category === "contest"
            ? {
                postType: "contest",
                mood,
                contestName,
                contestMode,
                contestChars:
                  contestMode === "chars" || contestMode === "cuts"
                    ? Number(contestChars) || 0
                    : undefined,
                contestComplete: contestMode === "complete" ? contestComplete : undefined,
                contestRound: contestMode === "round" ? Number(contestRound) || 0 : undefined,
              }
            : category === "duel"
              ? { postType: "duel", mood, challengeId: duelId }
              : {
                  postType: "challenge",
                  mood,
                  challengeId,
                  draftDone: selectedChallengeKind === "monthly_draft" ? draftDone : undefined,
                },
      bgColor
    );

    setPending(false);
    if ("error" in result) {
      setError(result.error);
      return;
    }
    const emptyReactions = {
      heart: { count: 0, selfActive: false },
      clap: { count: 0, selfActive: false },
      fire: { count: 0, selfActive: false },
    };
    const newPost: FeedPost = {
      id: result.id,
      postType: result.postType,
      // 글 작성이 성공했다는 건 서버 액션이 로그인 확인을 이미 통과했다는
      // 뜻이라, 이 시점의 selfId는 항상 실제 로그인 사용자다.
      authorId: selfId!,
      authorName: selfName,
      characterId: selfCharacterId,
      authorPosition: selfPosition,
      mood: result.mood,
      focusMinutes: result.focusMinutes,
      chars: result.chars,
      meta: result.meta,
      createdAt: result.createdAt,
      createdAtLabel: t("justNow"),
      reactions: emptyReactions,
    };
    setPosts((prev) => [newPost, ...prev]);
    channelRef.current?.send({ type: "broadcast", event: "new-post", payload: { id: newPost.id } });
    if (result.postType === "challenge" && result.meta.achieved) {
      celebrate(t("challengeSuccessToast"));
    }
    resetComposer();
  };

  const remove = async (postId: string) => {
    if (!window.confirm(t("deleteConfirm"))) return;
    setPosts((prev) => prev.filter((p) => p.id !== postId));
    // DB에서 지운 뒤에 알린다 — 받는 쪽이 DB를 확인해서 지워졌을 때만 화면에서 뺀다.
    await deleteFeedPost(postId);
    channelRef.current?.send({ type: "broadcast", event: "delete-post", payload: { id: postId } });
  };

  const react = async (postId: string, type: ReactionType) => {
    // 게스트는 반응을 남길 수 없다 — 로그인 안내 팝업을 띄운다.
    if (!gate.requireLogin()) return;
    if (!selfId) return;
    setPosts((prev) =>
      prev.map((p) => {
        if (p.id !== postId) return p;
        const current = p.reactions[type];
        const nextActive = !current.selfActive;
        return {
          ...p,
          reactions: {
            ...p.reactions,
            [type]: { count: current.count + (nextActive ? 1 : -1), selfActive: nextActive },
          },
        };
      })
    );
    await toggleFeedReaction(postId, type);
  };

  return (
    <>
    {celebrationToast}
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[120px_1fr]">
      <div data-liquid-slider="" className="flex flex-row flex-wrap gap-1.5 lg:flex-col lg:flex-nowrap lg:border-r lg:border-neutral-100 lg:pr-4 dark:lg:border-neutral-800">
        {CATEGORIES.map((c) => (
          <button
            key={c}
            data-on={category === c || undefined}
            onClick={() => setCategory(c)}
            className={`flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-left text-sm font-medium transition lg:rounded-md ${
              category === c
                ? "bg-neutral-900 text-white dark:bg-white dark:text-neutral-900"
                : "text-neutral-600 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800"
            }`}
          >
            <span aria-hidden>{CATEGORY_ICON[c]}</span>
            {t(`category.${c}`)}
          </button>
        ))}
      </div>

      <div className="flex flex-col gap-6">
        {category !== "all" && (
        <div className="flex flex-col gap-3 rounded-2xl border border-neutral-200 bg-neutral-50/60 p-4 shadow-sm dark:border-neutral-700 dark:bg-neutral-900/40">
          <div className="flex items-start gap-3">
            <div className="flex flex-col items-center gap-1.5">
              <Avatar characterId={selfCharacterId} />
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setColorPickerOpen((v) => !v)}
                  title={t("bgColorLabel")}
                  aria-label={t("bgColorLabel")}
                  className={`h-5 w-5 rounded-full border-2 transition hover:opacity-80 ${
                    bgColor ? "border-neutral-500 dark:border-neutral-300" : "border-dashed border-neutral-500 bg-white dark:border-neutral-400 dark:bg-neutral-800"
                  }`}
                  style={bgColor ? { backgroundColor: bgColor } : undefined}
                />
                {colorPickerOpen && (
                  <>
                    <div
                      onClick={() => setColorPickerOpen(false)}
                      className="fixed inset-0 z-10 bg-neutral-900/20"
                    />
                    <div className="fixed left-1/2 top-1/2 z-20 w-[min(16rem,calc(100vw-2.5rem))] -translate-x-1/2 -translate-y-1/2 rounded-md border border-neutral-300 bg-white p-3 shadow-lg dark:border-neutral-700 dark:bg-neutral-900">
                      <p className="mb-2 text-xs font-medium text-neutral-500 dark:text-neutral-400">
                        {t("bgColorLabel")}
                      </p>
                      <div className="grid grid-cols-5 gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setBgColor(null);
                            setColorPickerOpen(false);
                          }}
                          title={t("bgColorNone")}
                          aria-label={t("bgColorNone")}
                          className={`flex h-7 w-7 items-center justify-center rounded-full border bg-white text-xs text-neutral-400 transition dark:bg-neutral-800 ${
                            bgColor === null
                              ? "ring-2 ring-neutral-900 ring-offset-2 dark:ring-white"
                              : "border-neutral-200 hover:opacity-80 dark:border-neutral-600"
                          }`}
                        >
                          ✕
                        </button>
                        {PASTEL_COLORS.map((c) => (
                          <button
                            key={c}
                            type="button"
                            onClick={() => {
                              setBgColor(c);
                              setColorPickerOpen(false);
                            }}
                            title={c}
                            aria-label={c}
                            className={`h-7 w-7 rounded-full transition ${
                              bgColor === c
                                ? "ring-2 ring-neutral-900 ring-offset-2 dark:ring-white"
                                : "opacity-90 hover:opacity-100"
                            }`}
                            style={{ backgroundColor: c }}
                          />
                        ))}
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>
            <input
              value={mood}
              onChange={(e) => setMood(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && !e.nativeEvent.isComposing && submit()}
              placeholder={t("moodPlaceholder")}
              className="min-w-0 flex-1 rounded-full border border-neutral-200 bg-white px-4 py-2.5 text-sm text-neutral-900 outline-none focus:border-neutral-400 dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
            />
            <button
              onClick={submit}
              disabled={pending || !canSubmit}
              className="shrink-0 rounded-full bg-neutral-900 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-neutral-700 disabled:opacity-50 dark:bg-white dark:text-neutral-900 dark:hover:bg-neutral-200"
            >
              {pending ? t("posting") : t("post")}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3 pl-[52px] text-xs text-neutral-500 dark:text-neutral-400">
            {category === "write" && (
              <>
                <span className="rounded-full bg-white px-2.5 py-1 dark:bg-neutral-800">
                  ⏱ {t("focusLabel")} {todayFocusMinutes}
                  {t("minuteUnit")}
                </span>
                <span className="rounded-full bg-white px-2.5 py-1 dark:bg-neutral-800">
                  {selfPosition === "webtoon" ? "🎨" : "✍️"}{" "}
                  {selfPosition === "webtoon" ? t("cutsLabel") : t("charsLabel")}{" "}
                  {todayChars.toLocaleString()}
                  {selfPosition === "webtoon" ? t("cutUnit") : t("charUnit")}
                </span>
                <span className="text-[11px] text-neutral-400">{t("autoFilledHint")}</span>
              </>
            )}
            {category === "submission" && (
              <>
                <label className="flex items-center gap-1.5">
                  {t("publisherCountFieldLabel")}
                  <input
                    type="number"
                    min={0}
                    value={publisherCount}
                    onChange={(e) => setPublisherCount(e.target.value)}
                    className="w-16 rounded-md border border-neutral-200 bg-white px-2 py-1 text-xs text-neutral-900 outline-none focus:border-neutral-400 dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
                  />
                  {t("countUnit")}
                </label>
                <label className="flex items-center gap-1.5">
                  {t("genreLabel")}
                  <input
                    value={genre}
                    onChange={(e) => setGenre(e.target.value)}
                    placeholder={t("genrePlaceholder")}
                    className="w-28 rounded-md border border-neutral-200 bg-white px-2 py-1 text-xs text-neutral-900 outline-none focus:border-neutral-400 dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
                  />
                </label>
              </>
            )}
            {category === "contest" && (
              <>
                <label className="flex items-center gap-1.5">
                  {t("contestNameLabel")}
                  <input
                    value={contestName}
                    onChange={(e) => setContestName(e.target.value)}
                    placeholder={t("contestNamePlaceholder")}
                    className="w-36 rounded-md border border-neutral-200 bg-white px-2 py-1 text-xs text-neutral-900 outline-none focus:border-neutral-400 dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
                  />
                </label>
                <label className="flex items-center gap-1.5">
                  {t("contestFieldLabel")}
                  <select
                    value={contestMode}
                    onChange={(e) =>
                      setContestMode(e.target.value as "chars" | "cuts" | "complete" | "round")
                    }
                    className="rounded-md border border-neutral-200 bg-white px-2 py-1 text-xs text-neutral-900 outline-none focus:border-neutral-400 dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
                  >
                    <option value="cuts">{t("contestFieldCuts")}</option>
                    <option value="chars">{t("contestFieldChars")}</option>
                    <option value="complete">{t("contestFieldComplete")}</option>
                    <option value="round">{t("contestFieldRound")}</option>
                  </select>
                </label>
                {(contestMode === "chars" || contestMode === "cuts") && (
                  <label className="flex items-center gap-1.5">
                    {contestMode === "cuts" ? t("contestCutsLabel") : t("contestCharsLabel")}
                    <input
                      type="number"
                      min={0}
                      value={contestChars}
                      onChange={(e) => setContestChars(e.target.value)}
                      className="w-24 rounded-md border border-neutral-200 bg-white px-2 py-1 text-xs text-neutral-900 outline-none focus:border-neutral-400 dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
                    />
                    {contestMode === "cuts" ? t("cutUnit") : t("charUnit")}
                  </label>
                )}
                {contestMode === "complete" && (
                  <label className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={contestComplete}
                      onChange={(e) => setContestComplete(e.target.checked)}
                      className="accent-neutral-900"
                    />
                    {t("contestFieldComplete")}
                  </label>
                )}
                {contestMode === "round" && (
                  <label className="flex items-center gap-1.5">
                    {t("contestRoundLabel")}
                    <input
                      type="number"
                      min={0}
                      value={contestRound}
                      onChange={(e) => setContestRound(e.target.value)}
                      placeholder={t("contestRoundPlaceholder")}
                      className="w-20 rounded-md border border-neutral-200 bg-white px-2 py-1 text-xs text-neutral-900 outline-none focus:border-neutral-400 dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
                    />
                    {t("contestRoundUnit")}
                  </label>
                )}
              </>
            )}
            {category === "duel" && (
              <label className="flex items-center gap-1.5">
                {t("duelSelectLabel")}
                {duelOptions.length === 0 ? (
                  <span className="text-neutral-400">{t("noDuels")}</span>
                ) : (
                  <select
                    value={duelId}
                    onChange={(e) => setDuelId(e.target.value)}
                    className="rounded-md border border-neutral-200 bg-white px-2 py-1 text-xs text-neutral-900 outline-none focus:border-neutral-400 dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
                  >
                    <option value="">{t("selectPlaceholder")}</option>
                    {duelOptions.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.title}
                      </option>
                    ))}
                  </select>
                )}
              </label>
            )}
            {category === "challenge" && (
              <label className="flex items-center gap-1.5">
                {t("challengeSelectLabel")}
                {challengeOptions.length === 0 ? (
                  <span className="text-neutral-400">{t("noChallenges")}</span>
                ) : (
                  <select
                    value={challengeId}
                    onChange={(e) => setChallengeId(e.target.value)}
                    className="rounded-md border border-neutral-200 bg-white px-2 py-1 text-xs text-neutral-900 outline-none focus:border-neutral-400 dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
                  >
                    <option value="">{t("selectPlaceholder")}</option>
                    {challengeOptions.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title}
                      </option>
                    ))}
                  </select>
                )}
              </label>
            )}
            {category === "challenge" && challengeId && selectedChallengeKind === "monthly_draft" && (
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={draftDone}
                  onChange={(e) => setDraftDone(e.target.checked)}
                  className="accent-neutral-900"
                />
                {t("draftDoneCheckLabel")}
              </label>
            )}
            {category === "challenge" &&
              challengeId &&
              (selectedChallengeKind === "daily1k" || selectedChallengeKind === "daily5k" || selectedChallengeKind === "daily10k") && (
                <span className="rounded-full bg-white px-2.5 py-1 dark:bg-neutral-800">
                  ✍️ {t("charsLabel")} {todayChars.toLocaleString()}
                  {t("charUnit")}
                  <span className="ml-1 text-[11px] text-neutral-400">{t("autoFilledHint")}</span>
                </span>
              )}
          </div>
          {error && <p className="pl-[52px] text-xs text-red-500">{error}</p>}
        </div>
        )}

        {visiblePosts.length === 0 ? (
          <p className="text-center text-xs text-neutral-400">{t("noPosts")}</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {visiblePosts.map((p) => (
              <li
                key={p.id}
                className={`relative overflow-hidden rounded-2xl border p-4 shadow-sm transition hover:shadow-md ${
                  p.meta.bgColor
                    ? `border-black/5 dark:border-white/10 ${pastelCardClass(p.meta.bgColor)}`
                    : "border-neutral-200 bg-white dark:border-neutral-700 dark:bg-neutral-900"
                }`}
              >
                <div className="flex items-start gap-3">
                  <Avatar characterId={p.characterId} size={36} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex min-w-0 items-center gap-1.5 truncate text-sm font-semibold text-neutral-900 dark:text-white">
                        {p.authorName}
                        <span aria-hidden className="text-xs">
                          {CATEGORY_ICON[p.postType]}
                        </span>
                      </span>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="text-[11px] text-neutral-400">{p.createdAtLabel}</span>
                        {p.authorId === selfId && (
                          <button
                            onClick={() => remove(p.id)}
                            title={t("delete")}
                            className="text-neutral-300 transition hover:text-red-500 dark:text-neutral-600"
                          >
                            ✕
                          </button>
                        )}
                      </div>
                    </div>
                    <p className="mt-1 whitespace-pre-wrap text-sm text-neutral-700 dark:text-neutral-200">
                      {p.mood}
                    </p>
                    <PostBadges post={p} t={t} />
                  </div>
                </div>
                <div className="flex gap-1.5 border-t border-neutral-100 pt-2.5 pl-[48px] dark:border-neutral-800">
                  {(Object.keys(REACTION_EMOJI) as ReactionType[]).map((type) => {
                    const r = p.reactions[type];
                    return (
                      <button
                        key={type}
                        onClick={() => react(p.id, type)}
                        className={`flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                          r.selfActive
                            ? "border-neutral-900 bg-neutral-900 text-white dark:border-white dark:bg-white dark:text-neutral-900"
                            : "border-neutral-200 text-neutral-500 hover:bg-neutral-50 dark:border-neutral-700 dark:text-neutral-400 dark:hover:bg-neutral-800"
                        }`}
                      >
                        <span aria-hidden>{REACTION_EMOJI[type]}</span>
                        {t(`reaction.${type}`)}
                        {r.count > 0 && <span>{r.count}</span>}
                      </button>
                    );
                  })}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
    </>
  );
}
