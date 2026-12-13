"use client";

import type { ParsedZipEntry } from "@/lib/instagram-export";
import { formatFollowDate, formatShortDate } from "@/lib/instagram-username";
import type { SavedSnapshot } from "@/lib/storage";
import { diffWithSnapshot } from "@/lib/storage";
import { useMemo, useRef } from "react";

type SnapshotCompareBarProps = {
  // History mode (saved in localStorage)
  historySnapshots: SavedSnapshot[];
  selectedHistoryBaselineId: string | null;
  autoSaveEnabled: boolean;
  onToggleAutoSave: (enabled: boolean) => void;
  onSelectHistoryBaseline: (id: string | null) => void;
  onSaveCurrentSnapshot: () => void;
  onDeleteHistorySnapshot: (id: string) => void;
  onClearAllHistory: () => void;
  onExportHistory: () => void;
  onImportHistoryFile: (file: File) => void;

  // Multi-ZIP batch mode
  multiZips: ParsedZipEntry[];
  multiBaselineId: string | null;
  multiTargetId: string | null;
  onSelectMultiBaseline: (id: string) => void;
  onSelectMultiTarget: (id: string) => void;
  onAddMoreZips: (files: File[]) => void;
  onSaveMultiZipsToHistory: () => void;
  onExitMultiZipMode: () => void;

  notice: string | null;
};

export function SnapshotCompareBar({
  historySnapshots,
  selectedHistoryBaselineId,
  autoSaveEnabled,
  onToggleAutoSave,
  onSelectHistoryBaseline,
  onSaveCurrentSnapshot,
  onDeleteHistorySnapshot,
  onClearAllHistory,
  onExportHistory,
  onImportHistoryFile,
  multiZips,
  multiBaselineId,
  multiTargetId,
  onSelectMultiBaseline,
  onSelectMultiTarget,
  onAddMoreZips,
  onSaveMultiZipsToHistory,
  onExitMultiZipMode,
  notice,
}: SnapshotCompareBarProps) {
  const historyImportRef = useRef<HTMLInputElement>(null);
  const addZipsRef = useRef<HTMLInputElement>(null);

  const isMultiZipMode = multiZips.length >= 2;

  // Compute step-by-step deltas across all uploaded ZIPs in chronological order
  const timelineRows = useMemo(() => {
    if (!isMultiZipMode) return [];
    return multiZips.map((entry, idx) => {
      const prev = idx > 0 ? multiZips[idx - 1] : null;
      const stepDiff = prev ? diffWithSnapshot(entry.data, prev.data) : null;
      return {
        entry,
        prev,
        followers: entry.data.followerUsernames.length,
        following: entry.data.followingUsernames.length,
        lostFollowers: stepDiff?.lostFollowers.length ?? 0,
        newFollowers: stepDiff?.newFollowers.length ?? 0,
        newlyFollowed: stepDiff?.newlyFollowed.length ?? 0,
        unfollowedByYou: stepDiff?.unfollowedByYou.length ?? 0,
      };
    });
  }, [isMultiZipMode, multiZips]);

  return (
    <div className="space-y-4 rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">
              {isMultiZipMode
                ? `Multi-ZIP Comparison (${multiZips.length} exports)`
                : "Export Comparison & Local History"}
            </h3>
            <span
              className={[
                "rounded-full px-2 py-0.5 text-[11px] font-medium",
                isMultiZipMode
                  ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                  : "bg-indigo-100 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300",
              ].join(" ")}
            >
              {isMultiZipMode ? "Multi-ZIP Mode" : `${historySnapshots.length} saved locally`}
            </span>
          </div>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            {isMultiZipMode
              ? "Compare any two uploaded ZIPs below, or click Inspect Diff on a row in the timeline."
              : "Uploads are stored locally in your browser so future exports automatically highlight lost and new followers."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => addZipsRef.current?.click()}
            className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-medium text-indigo-700 transition-colors hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-300 dark:hover:bg-indigo-950"
          >
            + Add ZIP(s) to Compare
          </button>

          {isMultiZipMode ? (
            <>
              <button
                type="button"
                onClick={onSaveMultiZipsToHistory}
                className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white shadow-sm transition-colors hover:bg-indigo-500 dark:bg-indigo-500 dark:hover:bg-indigo-400"
              >
                Save All to History
              </button>
              <button
                type="button"
                onClick={onExitMultiZipMode}
                className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200 dark:hover:bg-zinc-800"
              >
                Use Single View
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={onSaveCurrentSnapshot}
                className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white shadow-sm transition-colors hover:bg-indigo-500 dark:bg-indigo-500 dark:hover:bg-indigo-400"
              >
                Save Snapshot
              </button>
              <button
                type="button"
                onClick={() => historyImportRef.current?.click()}
                className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200 dark:hover:bg-zinc-800"
              >
                Import History
              </button>
              {historySnapshots.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={onExportHistory}
                    className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200 dark:hover:bg-zinc-800"
                  >
                    Export History
                  </button>
                  <button
                    type="button"
                    onClick={onClearAllHistory}
                    className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 dark:border-zinc-700 dark:bg-zinc-950 dark:text-red-400 dark:hover:bg-red-950/30"
                  >
                    Clear All
                  </button>
                </>
              )}
            </>
          )}

          <input
            ref={addZipsRef}
            type="file"
            accept=".zip,application/zip"
            multiple
            className="sr-only"
            onChange={(e) => {
              if (e.target.files?.length) {
                onAddMoreZips(Array.from(e.target.files));
              }
              e.target.value = "";
            }}
          />
          <input
            ref={historyImportRef}
            type="file"
            accept=".json,application/json"
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onImportHistoryFile(file);
              e.target.value = "";
            }}
          />
        </div>
      </div>

      {notice && (
        <p className="rounded-lg bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
          {notice}
        </p>
      )}

      {isMultiZipMode ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-12 sm:items-end">
            <label className="flex flex-col gap-1 text-xs sm:col-span-5">
              <span className="font-medium text-zinc-700 dark:text-zinc-300">
                Baseline (Older ZIP)
              </span>
              <select
                value={multiBaselineId ?? ""}
                onChange={(e) => onSelectMultiBaseline(e.target.value)}
                className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
              >
                {multiZips.map((z) => (
                  <option key={z.id} value={z.id}>
                    {z.label} ({z.data.followerUsernames.length} followers)
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1 text-xs sm:col-span-5">
              <span className="font-medium text-zinc-700 dark:text-zinc-300">
                Compare To (Newer ZIP)
              </span>
              <select
                value={multiTargetId ?? ""}
                onChange={(e) => onSelectMultiTarget(e.target.value)}
                className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
              >
                {multiZips.map((z) => (
                  <option key={z.id} value={z.id}>
                    {z.label} ({z.data.followerUsernames.length} followers)
                  </option>
                ))}
              </select>
            </label>

            <div className="sm:col-span-2">
              <button
                type="button"
                onClick={() => {
                  onSelectMultiBaseline(multiZips[0].id);
                  onSelectMultiTarget(multiZips[multiZips.length - 1].id);
                }}
                className="w-full rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200 dark:hover:bg-zinc-800"
              >
                First → Last
              </button>
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border border-zinc-200 dark:border-zinc-800">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="bg-zinc-50 text-zinc-600 dark:bg-zinc-950 dark:text-zinc-400">
                <tr>
                  <th className="px-3 py-2 font-medium">Export</th>
                  <th className="px-3 py-2 font-medium text-right">Followers</th>
                  <th className="px-3 py-2 font-medium text-right">Following</th>
                  <th className="px-3 py-2 font-medium text-right">
                    Changes vs Previous
                  </th>
                  <th className="px-3 py-2 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {timelineRows.map((row) => {
                  const isActivePair =
                    row.prev &&
                    multiBaselineId === row.prev.id &&
                    multiTargetId === row.entry.id;

                  return (
                    <tr
                      key={row.entry.id}
                      className={
                        isActivePair
                          ? "bg-emerald-50/60 dark:bg-emerald-950/20"
                          : "bg-white dark:bg-zinc-900"
                      }
                    >
                      <td className="px-3 py-2">
                        <div className="font-medium text-zinc-900 dark:text-zinc-100">
                          {formatShortDate(row.entry.exportDateMs) || "Export"}
                        </div>
                        <div className="max-w-[220px] truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                          {row.entry.fileName}
                        </div>
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-zinc-800 dark:text-zinc-200">
                        {row.followers.toLocaleString()}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-zinc-800 dark:text-zinc-200">
                        {row.following.toLocaleString()}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {row.prev ? (
                          <div className="flex flex-wrap justify-end gap-1.5">
                            <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[11px] font-medium text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                              +{row.newFollowers} new
                            </span>
                            <span className="rounded bg-red-100 px-1.5 py-0.5 text-[11px] font-medium text-red-800 dark:bg-red-950/60 dark:text-red-300">
                              -{row.lostFollowers} lost
                            </span>
                          </div>
                        ) : (
                          <span className="text-zinc-400">Starting point</span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-right">
                        {row.prev ? (
                          <button
                            type="button"
                            onClick={() => {
                              onSelectMultiBaseline(row.prev!.id);
                              onSelectMultiTarget(row.entry.id);
                            }}
                            className={[
                              "rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors",
                              isActivePair
                                ? "bg-emerald-600 text-white"
                                : "border border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200 dark:hover:bg-zinc-800",
                            ].join(" ")}
                          >
                            {isActivePair ? "Inspecting" : "Inspect Diff"}
                          </button>
                        ) : (
                          <span className="text-[11px] text-zinc-400">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-3 border-t border-zinc-100 pt-3 dark:border-zinc-800 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex flex-1 flex-col gap-2 sm:flex-row sm:items-end">
            <label className="flex flex-1 flex-col gap-1 text-xs sm:max-w-md">
              <span className="font-medium text-zinc-700 dark:text-zinc-300">
                Compare current upload against saved snapshot
              </span>
              <select
                value={selectedHistoryBaselineId ?? ""}
                onChange={(e) =>
                  onSelectHistoryBaseline(e.target.value || null)
                }
                disabled={historySnapshots.length === 0}
                className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
              >
                <option value="">No comparison selected</option>
                {[...historySnapshots].reverse().map((snap) => (
                  <option key={snap.id} value={snap.id}>
                    {snap.label} — {formatFollowDate(snap.savedAt)} (
                    {snap.followerUsernames.length} followers,{" "}
                    {snap.followingUsernames.length} following)
                  </option>
                ))}
              </select>
            </label>

            {selectedHistoryBaselineId && (
              <button
                type="button"
                onClick={() =>
                  onDeleteHistorySnapshot(selectedHistoryBaselineId)
                }
                className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs font-medium text-red-600 hover:bg-red-50 dark:border-zinc-700 dark:bg-zinc-950 dark:text-red-400 dark:hover:bg-red-950/30"
              >
                Delete Selected
              </button>
            )}
          </div>

          <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300">
            <input
              type="checkbox"
              checked={autoSaveEnabled}
              onChange={(e) => onToggleAutoSave(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-zinc-300 text-indigo-600 focus:ring-indigo-500"
            />
            Auto-save uploads to browser history
          </label>
        </div>
      )}
    </div>
  );
}
