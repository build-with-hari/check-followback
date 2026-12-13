"use client";

import type { ResultCategoryId } from "@/lib/result-category";
import { CATEGORY_LABELS } from "@/lib/result-category";

type SummaryCountsProps = {
  totalFollowing: number;
  totalFollowers: number;
  notFollowingBack: number;
  peopleYouDontFollowBack: number;
  mutuals: number;
  pendingRequests: number;
  recentlyUnfollowed: number;
  diffLabel?: string | null;
  diffCounts?: {
    lostFollowers: number;
    newFollowers: number;
    newlyFollowed: number;
    unfollowedByYou: number;
  } | null;
  selectedCategory: ResultCategoryId;
  onSelect: (id: ResultCategoryId) => void;
};

const CORE_CARDS: ResultCategoryId[] = [
  "following",
  "followers",
  "notFollowingBack",
  "peopleYouDontFollowBack",
  "mutuals",
];

const EXTRA_CARDS: ResultCategoryId[] = [
  "pendingRequests",
  "recentlyUnfollowed",
];

const DIFF_CARDS: ResultCategoryId[] = [
  "lostFollowers",
  "newFollowers",
  "newlyFollowed",
  "unfollowedByYou",
];

function countForCategory(
  id: ResultCategoryId,
  props: Omit<SummaryCountsProps, "selectedCategory" | "onSelect" | "diffLabel">,
): number {
  switch (id) {
    case "following":
      return props.totalFollowing;
    case "followers":
      return props.totalFollowers;
    case "notFollowingBack":
      return props.notFollowingBack;
    case "peopleYouDontFollowBack":
      return props.peopleYouDontFollowBack;
    case "mutuals":
      return props.mutuals;
    case "pendingRequests":
      return props.pendingRequests;
    case "recentlyUnfollowed":
      return props.recentlyUnfollowed;
    case "lostFollowers":
      return props.diffCounts?.lostFollowers ?? 0;
    case "newFollowers":
      return props.diffCounts?.newFollowers ?? 0;
    case "newlyFollowed":
      return props.diffCounts?.newlyFollowed ?? 0;
    case "unfollowedByYou":
      return props.diffCounts?.unfollowedByYou ?? 0;
  }
}

export function SummaryCounts({
  selectedCategory,
  onSelect,
  diffLabel,
  ...counts
}: SummaryCountsProps) {
  const showExtras = counts.pendingRequests > 0 || counts.recentlyUnfollowed > 0;
  const showDiffs = Boolean(counts.diffCounts);

  const renderCard = (id: ResultCategoryId, accent?: "emerald" | "amber") => {
    const isActive = id === selectedCategory;
    const value = countForCategory(id, counts);

    const activeStyles =
      accent === "emerald"
        ? "border-emerald-600 bg-emerald-600 text-white dark:border-emerald-500 dark:bg-emerald-500"
        : accent === "amber"
          ? "border-amber-600 bg-amber-600 text-white dark:border-amber-500 dark:bg-amber-500"
          : "border-indigo-600 bg-indigo-600 text-white dark:border-indigo-500 dark:bg-indigo-500";

    const activeLabelStyles =
      accent === "emerald"
        ? "text-emerald-100"
        : accent === "amber"
          ? "text-amber-100"
          : "text-indigo-100";

    return (
      <button
        key={id}
        type="button"
        aria-pressed={isActive}
        onClick={() => onSelect(id)}
        className={[
          "cursor-pointer rounded-xl border px-4 py-3 text-left shadow-sm transition-colors",
          isActive
            ? activeStyles
            : "border-zinc-200 bg-white hover:border-zinc-300 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950 dark:hover:border-zinc-700 dark:hover:bg-zinc-900",
        ].join(" ")}
      >
        <div
          className={[
            "text-2xl font-semibold tabular-nums",
            isActive ? "text-white" : "text-zinc-900 dark:text-zinc-50",
          ].join(" ")}
        >
          {value.toLocaleString()}
        </div>
        <div
          className={[
            "mt-1 text-xs font-medium",
            isActive ? activeLabelStyles : "text-zinc-500 dark:text-zinc-400",
          ].join(" ")}
        >
          {CATEGORY_LABELS[id]}
        </div>
      </button>
    );
  };

  return (
    <div className="space-y-4">
      <div
        className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5"
        role="group"
        aria-label="Core follow categories"
      >
        {CORE_CARDS.map((id) => renderCard(id))}
      </div>

      {showDiffs && (
        <div className="space-y-1.5">
          <div className="text-xs font-medium uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
            {diffLabel ? `Changes: ${diffLabel}` : "Changes Since Baseline"}
          </div>
          <div
            className="grid grid-cols-2 gap-3 sm:grid-cols-4"
            role="group"
            aria-label="Changes between exports"
          >
            {DIFF_CARDS.map((id) => renderCard(id, "emerald"))}
          </div>
        </div>
      )}

      {showExtras && (
        <div className="space-y-1.5">
          <div className="text-xs font-medium uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
            Extra Export Data
          </div>
          <div
            className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5"
            role="group"
            aria-label="Extra export categories"
          >
            {EXTRA_CARDS.map((id) => renderCard(id, "amber"))}
          </div>
        </div>
      )}
    </div>
  );
}
