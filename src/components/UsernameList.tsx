import type { FollowAccount } from "@/lib/compare-follow-lists";
import { formatFollowDate } from "@/lib/instagram-username";
import type { ResultCategoryId } from "@/lib/result-category";

type UsernameListProps = {
  accounts: FollowAccount[];
  category: ResultCategoryId;
  emptyMessage: string;
};

function instagramProfileUrl(username: string): string {
  return `https://www.instagram.com/${encodeURIComponent(username)}/`;
}

function renderDateMeta(account: FollowAccount, category: ResultCategoryId) {
  const youFollowed = formatFollowDate(account.youFollowedAt);
  const followedYou = formatFollowDate(account.followedYouAt);

  if (category === "following" || category === "notFollowingBack") {
    return (
      <span>
        You followed:{" "}
        <span className="text-zinc-700 dark:text-zinc-300">
          {youFollowed || "Unknown date"}
        </span>
      </span>
    );
  }

  if (category === "followers" || category === "peopleYouDontFollowBack") {
    return (
      <span>
        Followed you:{" "}
        <span className="text-zinc-700 dark:text-zinc-300">
          {followedYou || "Unknown date"}
        </span>
      </span>
    );
  }

  // Mutuals: display both follow timestamps
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-0.5 sm:justify-end">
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
}: UsernameListProps) {
  if (accounts.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-zinc-200 px-4 py-8 text-center text-sm text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
        {emptyMessage}
      </p>
    );
  }

  return (
    <ul className="max-h-[min(420px,50vh)] divide-y divide-zinc-100 overflow-y-auto rounded-lg border border-zinc-200 bg-white dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-950">
      {accounts.map((account) => (
        <li
          key={account.username}
          className="flex flex-col gap-1 px-4 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
        >
          <a
            href={instagramProfileUrl(account.username)}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Open @${account.username} on Instagram`}
            title={`Open @${account.username} on Instagram`}
            className="shrink-0 cursor-pointer font-mono text-sm text-zinc-900 underline-offset-2 hover:text-indigo-600 hover:underline dark:text-zinc-100 dark:hover:text-indigo-400"
          >
            @{account.username}
          </a>
          <div className="text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
            {renderDateMeta(account, category)}
          </div>
        </li>
      ))}
    </ul>
  );
}
