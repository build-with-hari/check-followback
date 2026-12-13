"use client";

import type { ExportInsights } from "@/lib/compare-follow-lists";
import { formatFollowDate, formatShortDate } from "@/lib/instagram-username";
import type { SavedSnapshot } from "@/lib/storage";
import { useRef } from "react";

type InsightsBarProps = {
  insights: ExportInsights;
  savedSnapshot: SavedSnapshot | null;
  onSaveSnapshot: () => void;
  onClearSnapshot: () => void;
  onExportSnapshot: () => void;
  onImportSnapshotFile: (file: File) => void;
  snapshotNotice: string | null;
};

export function InsightsBar({
  insights,
  savedSnapshot,
  onSaveSnapshot,
  onClearSnapshot,
  onExportSnapshot,
  onImportSnapshotFile,
  snapshotNotice,
}: InsightsBarProps) {
  const snapshotInputRef = useRef<HTMLInputElement>(null);

  return (
    <div className="space-y-3">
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

      <div className="flex flex-col gap-3 rounded-xl border border-zinc-200 bg-white px-4 py-3 text-sm shadow-sm dark:border-zinc-800 dark:bg-zinc-900 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-0.5">
          <div className="font-medium text-zinc-900 dark:text-zinc-100">
            {savedSnapshot
              ? "Baseline snapshot active (comparing for changes)"
              : "Track unfollowers over time"}
          </div>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            {savedSnapshot
              ? `Saved on ${formatFollowDate(savedSnapshot.savedAt)} (${savedSnapshot.followerUsernames.length.toLocaleString()} followers, ${savedSnapshot.followingUsernames.length.toLocaleString()} following).`
              : "Save this export as a local baseline snapshot so future uploads show Lost Followers and New Followers."}
          </p>
          {snapshotNotice && (
            <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
              {snapshotNotice}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onSaveSnapshot}
            className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white shadow-sm transition-colors hover:bg-indigo-500 dark:bg-indigo-500 dark:hover:bg-indigo-400"
          >
            {savedSnapshot ? "Update Baseline" : "Save as Baseline"}
          </button>

          <button
            type="button"
            onClick={() => snapshotInputRef.current?.click()}
            className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            Import Snapshot
          </button>

          {savedSnapshot && (
            <>
              <button
                type="button"
                onClick={onExportSnapshot}
                className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200 dark:hover:bg-zinc-800"
              >
                Export Snapshot
              </button>
              <button
                type="button"
                onClick={onClearSnapshot}
                className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-red-600 transition-colors hover:bg-red-50 dark:border-zinc-700 dark:bg-zinc-950 dark:text-red-400 dark:hover:bg-red-950/30"
              >
                Clear
              </button>
            </>
          )}

          <input
            ref={snapshotInputRef}
            type="file"
            accept=".json,application/json"
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onImportSnapshotFile(file);
              e.target.value = "";
            }}
          />
        </div>
      </div>
    </div>
  );
}
