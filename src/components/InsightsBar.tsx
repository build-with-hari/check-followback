"use client";

import type { ExportInsights } from "@/lib/compare-follow-lists";
import { formatShortDate } from "@/lib/instagram-username";

type InsightsBarProps = {
  insights: ExportInsights;
};

export function InsightsBar({ insights }: InsightsBarProps) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      <div className="rounded-xl border border-zinc-200 bg-white px-4 py-3 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
        <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
          Follow-Back Ratio
        </div>
        <div className="mt-1 text-xl font-semibold tabular-nums text-zinc-900 dark:text-zinc-50">
          {insights.followBackRatio.toFixed(1)}%
        </div>
        <div className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
          Of accounts you follow
        </div>
      </div>

      <div className="rounded-xl border border-zinc-200 bg-white px-4 py-3 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
        <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
          Oldest Follower
        </div>
        <div className="mt-1 truncate font-mono text-sm font-semibold text-zinc-900 dark:text-zinc-50">
          {insights.oldestFollower ? `@${insights.oldestFollower.username}` : "—"}
        </div>
        <div className="mt-0.5 text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
          {insights.oldestFollower
            ? formatShortDate(insights.oldestFollower.followedYouAt) || "Unknown date"
            : "No timestamp data"}
        </div>
      </div>

      <div className="rounded-xl border border-zinc-200 bg-white px-4 py-3 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
        <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
          Most Recent Follower
        </div>
        <div className="mt-1 truncate font-mono text-sm font-semibold text-zinc-900 dark:text-zinc-50">
          {insights.newestFollower ? `@${insights.newestFollower.username}` : "—"}
        </div>
        <div className="mt-0.5 text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
          {insights.newestFollower
            ? formatShortDate(insights.newestFollower.followedYouAt) || "Unknown date"
            : "No timestamp data"}
        </div>
      </div>
    </div>
  );
}
