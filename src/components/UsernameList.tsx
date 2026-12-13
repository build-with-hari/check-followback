"use client";

import type { FollowAccount } from "@/lib/compare-follow-lists";
import { getMutualFollowDirection } from "@/lib/compare-follow-lists";
import {
  decodeDeletedAccountId,
  formatFollowDate,
  isDeletedInstagramAccount,
} from "@/lib/instagram-username";
import type { ResultCategoryId } from "@/lib/result-category";
import { useState } from "react";

const PAGE_SIZE = 100;

type UsernameListProps = {
  accounts: FollowAccount[];
  category: ResultCategoryId;
  emptyMessage: string;
  whitelist: Set<string>;
  reviewed: Set<string>;
  onToggleWhitelist: (username: string) => void;
  onToggleReviewed: (username: string) => void;
  onMarkReviewed: (username: string) => void;
};

function instagramProfileUrl(username: string): string {
  return `https://www.instagram.com/${encodeURIComponent(username)}/`;
}

function renderDateMeta(account: FollowAccount, category: ResultCategoryId) {
  const youFollowed = formatFollowDate(account.youFollowedAt);
  const followedYou = formatFollowDate(account.followedYouAt);
  const eventDate = formatFollowDate(account.eventAt);

  if (category === "pendingRequests") {
    return (
      <span>
        Requested:{" "}
        <span className="text-zinc-700 dark:text-zinc-300">
          {eventDate || "Unknown date"}
        </span>
      </span>
    );
  }

  if (category === "recentlyUnfollowed") {
    return (
      <span>
        Unfollowed:{" "}
        <span className="text-zinc-700 dark:text-zinc-300">
          {eventDate || "Unknown date"}
        </span>
      </span>
    );
  }

  if (
    category === "following" ||
    category === "notFollowingBack" ||
    category === "unfollowedByYou"
  ) {
    return (
      <span>
        {category === "unfollowedByYou" ? "Previously followed:" : "You followed:"}{" "}
        <span className="text-zinc-700 dark:text-zinc-300">
          {youFollowed || "Unknown date"}
        </span>
      </span>
    );
  }

  if (
    category === "followers" ||
    category === "peopleYouDontFollowBack" ||
    category === "lostFollowers" ||
    category === "newFollowers"
  ) {
    return (
      <span>
        {category === "lostFollowers" ? "Had followed you:" : "Followed you:"}{" "}
        <span className="text-zinc-700 dark:text-zinc-300">
          {followedYou || "Unknown date"}
        </span>
      </span>
    );
  }

  // Mutuals: both timestamps + who followed first badge
  const direction = getMutualFollowDirection(account);
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 sm:justify-end">
      {direction && (
        <span
          className={[
            "rounded-full px-2 py-0.5 text-[11px] font-medium",
            direction === "they_first"
              ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
              : direction === "you_first"
                ? "bg-indigo-100 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300"
                : "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300",
          ].join(" ")}
        >
          {direction === "they_first"
            ? "They followed first"
            : direction === "you_first"
              ? "You followed first"
              : "Same time"}
        </span>
      )}
      <span>
        You followed:{" "}
        <span className="text-zinc-700 dark:text-zinc-300">
          {youFollowed || "Unknown"}
        </span>
      </span>
      <span>
        Followed you:{" "}
        <span className="text-zinc-700 dark:text-zinc-300">
          {followedYou || "Unknown"}
        </span>
      </span>
    </div>
  );
}

export function UsernameList({
  accounts,
  category,
  emptyMessage,
  whitelist,
  reviewed,
  onToggleWhitelist,
  onToggleReviewed,
  onMarkReviewed,
}: UsernameListProps) {
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  if (accounts.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-zinc-200 px-4 py-8 text-center text-sm text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
        {emptyMessage}
      </p>
    );
  }

  const visibleAccounts = accounts.slice(0, visibleCount);
  const remaining = accounts.length - visibleAccounts.length;
  const showWhitelistAction = category === "notFollowingBack";

  return (
    <div className="space-y-3">
      <ul className="max-h-[min(480px,55vh)] divide-y divide-zinc-100 overflow-y-auto rounded-lg border border-zinc-200 bg-white dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-950">
        {visibleAccounts.map((account) => {
          const isDeleted = isDeletedInstagramAccount(account.username);
          const decodedId = isDeleted
            ? decodeDeletedAccountId(account.username)
            : null;
          const isReviewed = reviewed.has(account.username);
          const isKept = whitelist.has(account.username);

          return (
            <li
              key={account.username}
              className={[
                "flex flex-col gap-2 px-4 py-2.5 transition-colors sm:flex-row sm:items-center sm:justify-between sm:gap-4",
                isReviewed ? "bg-zinc-50/80 dark:bg-zinc-900/40" : "",
              ].join(" ")}
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <input
                  type="checkbox"
                  checked={isReviewed}
                  onChange={() => onToggleReviewed(account.username)}
                  aria-label={`Mark @${account.username} as reviewed`}
                  title={isReviewed ? "Marked reviewed" : "Mark as reviewed"}
                  className="h-4 w-4 shrink-0 cursor-pointer rounded border-zinc-300 text-indigo-600 focus:ring-indigo-500 dark:border-zinc-600 dark:bg-zinc-900"
                />

                {isDeleted ? (
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <span
                      className="truncate font-mono text-sm text-zinc-500 dark:text-zinc-400"
                      title={
                        decodedId
                          ? `Permanently deleted account (Internal ID: ${decodedId})`
                          : "Permanently deleted Instagram account"
                      }
                    >
                      {account.username}
                    </span>
                    <span className="rounded bg-zinc-200 px-1.5 py-0.5 text-[11px] font-medium text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                      Deleted
                    </span>
                  </div>
                ) : (
                  <a
                    href={instagramProfileUrl(account.username)}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => onMarkReviewed(account.username)}
                    aria-label={`Open @${account.username} on Instagram`}
                    title={`Open @${account.username} on Instagram`}
                    className={[
                      "truncate cursor-pointer font-mono text-sm underline-offset-2 hover:text-indigo-600 hover:underline dark:hover:text-indigo-400",
                      isReviewed
                        ? "text-zinc-500 line-through decoration-zinc-400 dark:text-zinc-400"
                        : "text-zinc-900 dark:text-zinc-100",
                    ].join(" ")}
                  >
                    @{account.username}
                  </a>
                )}

                {isKept && (
                  <span className="shrink-0 rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                    Kept
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 sm:justify-end">
                <div className="text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
                  {renderDateMeta(account, category)}
                </div>

                {(showWhitelistAction || isKept) && (
                  <button
                    type="button"
                    onClick={() => onToggleWhitelist(account.username)}
                    className={[
                      "shrink-0 rounded-md border px-2 py-0.5 text-xs font-medium transition-colors",
                      isKept
                        ? "border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300 dark:hover:bg-amber-950"
                        : "border-zinc-200 bg-white text-zinc-600 hover:border-zinc-300 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800",
                    ].join(" ")}
                    title={
                      isKept
                        ? "Remove from Keep list"
                        : "Keep following (hide from Not Following Back)"
                    }
                  >
                    {isKept ? "Unkeep" : "Keep"}
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      {remaining > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400">
          <span>
            Displaying {visibleAccounts.length.toLocaleString()} of{" "}
            {accounts.length.toLocaleString()} matching accounts
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
              className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              Show {Math.min(PAGE_SIZE, remaining).toLocaleString()} more
            </button>
            <button
              type="button"
              onClick={() => setVisibleCount(accounts.length)}
              className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              Show all ({accounts.length.toLocaleString()})
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
