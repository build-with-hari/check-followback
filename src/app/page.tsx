"use client";

import { ExportCsvButton } from "@/components/ExportCsvButton";
import { ExportGuideModal } from "@/components/ExportGuideModal";
import { InsightsBar } from "@/components/InsightsBar";
import { PrivacyBanner } from "@/components/PrivacyBanner";
import { SummaryCounts } from "@/components/SummaryCounts";
import {
  UploadDropzone,
  type UploadDropzoneHandle,
} from "@/components/UploadDropzone";
import { UsernameList } from "@/components/UsernameList";
import type { CompareResult, FollowAccount } from "@/lib/compare-follow-lists";
import {
  compareFollowLists,
  computeExportInsights,
} from "@/lib/compare-follow-lists";
import type { CsvRow } from "@/lib/csv";
import type { InstagramParseSuccess } from "@/lib/instagram-export";
import { parseInstagramExportFromFiles } from "@/lib/instagram-export";
import {
  formatLocalDateStamp,
  isDeletedInstagramAccount,
  normalizeTimestampSeconds,
} from "@/lib/instagram-username";
import type { ResultCategoryId } from "@/lib/result-category";
import {
  CATEGORY_FILE_SLUGS,
  CATEGORY_LABELS,
} from "@/lib/result-category";
import type { SavedSnapshot } from "@/lib/storage";
import {
  clearSnapshot,
  diffWithSnapshot,
  downloadJsonFile,
  loadReviewed,
  loadSnapshot,
  loadWhitelist,
  parseSnapshotJson,
  parseWhitelistJson,
  saveReviewed,
  saveSnapshot,
  saveWhitelist,
} from "@/lib/storage";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

type SortOrder = "alpha" | "newest" | "oldest";
type DateFilter =
  | "all"
  | "last30d"
  | "last6m"
  | "last1y"
  | "older6m"
  | "older1y"
  | "unknown";

const DAY_SECONDS = 86_400;

function getCategoryTimestamp(
  account: FollowAccount,
  category: ResultCategoryId,
): number | null {
  switch (category) {
    case "pendingRequests":
    case "recentlyUnfollowed":
      return normalizeTimestampSeconds(account.eventAt);
    case "following":
    case "notFollowingBack":
    case "unfollowedByYou":
      return normalizeTimestampSeconds(account.youFollowedAt);
    case "followers":
    case "peopleYouDontFollowBack":
    case "lostFollowers":
    case "newFollowers":
      return normalizeTimestampSeconds(account.followedYouAt);
    case "mutuals": {
      const a = normalizeTimestampSeconds(account.youFollowedAt);
      const b = normalizeTimestampSeconds(account.followedYouAt);
      if (a !== null && b !== null) return Math.max(a, b);
      return a ?? b ?? null;
    }
  }
}

function matchesDateFilter(
  timestampSec: number | null,
  filter: DateFilter,
  nowSec: number,
): boolean {
  if (filter === "all") return true;
  if (filter === "unknown") return timestampSec === null;
  if (timestampSec === null) return false;

  const age = nowSec - timestampSec;
  switch (filter) {
    case "last30d":
      return age <= 30 * DAY_SECONDS;
    case "last6m":
      return age <= 183 * DAY_SECONDS;
    case "last1y":
      return age <= 365 * DAY_SECONDS;
    case "older6m":
      return age > 183 * DAY_SECONDS;
    case "older1y":
      return age > 365 * DAY_SECONDS;
  }
}

function sortAccounts(
  accounts: FollowAccount[],
  category: ResultCategoryId,
  sortOrder: SortOrder,
): FollowAccount[] {
  if (sortOrder === "alpha") return accounts;

  return [...accounts].sort((a, b) => {
    const ta = getCategoryTimestamp(a, category);
    const tb = getCategoryTimestamp(b, category);

    if (ta === null && tb === null) return a.username.localeCompare(b.username);
    if (ta === null) return 1;
    if (tb === null) return -1;

    if (ta !== tb) {
      return sortOrder === "newest" ? tb - ta : ta - tb;
    }
    return a.username.localeCompare(b.username);
  });
}

export default function Home() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [parsedExport, setParsedExport] =
    useState<InstagramParseSuccess | null>(null);
  const [compare, setCompare] = useState<CompareResult | null>(null);

  const [activeCategory, setActiveCategory] =
    useState<ResultCategoryId>("notFollowingBack");
  const [search, setSearch] = useState("");
  const [sortOrder, setSortOrder] = useState<SortOrder>("alpha");
  const [dateFilter, setDateFilter] = useState<DateFilter>("all");
  const [hideDeleted, setHideDeleted] = useState(true);
  const [hideReviewed, setHideReviewed] = useState(false);
  const [showKept, setShowKept] = useState(false);

  const [whitelistArr, setWhitelistArr] = useState<string[]>([]);
  const [reviewedArr, setReviewedArr] = useState<string[]>([]);
  const [savedSnapshot, setSavedSnapshot] = useState<SavedSnapshot | null>(null);
  const [snapshotNotice, setSnapshotNotice] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);

  const uploadDropzoneRef = useRef<UploadDropzoneHandle>(null);
  const whitelistInputRef = useRef<HTMLInputElement>(null);

  // Hydrate browser-local state after mount to avoid SSR hydration mismatches.
  useEffect(() => {
    setWhitelistArr(loadWhitelist());
    setReviewedArr(loadReviewed());
    setSavedSnapshot(loadSnapshot());
  }, []);

  const whitelistSet = useMemo(() => new Set(whitelistArr), [whitelistArr]);
  const reviewedSet = useMemo(() => new Set(reviewedArr), [reviewedArr]);

  const scrollToUpload = useCallback(() => {
    document.getElementById("upload-section")?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  }, []);

  const afterGuideClosePickFiles = useCallback(
    (mode: "json" | "zipOrJson") => {
      setGuideOpen(false);
      scrollToUpload();
      queueMicrotask(() => uploadDropzoneRef.current?.openFilePicker(mode));
    },
    [scrollToUpload],
  );

  const resetForNewUpload = useCallback(() => {
    setParsedExport(null);
    setCompare(null);
    setError(null);
    setSearch("");
    setSortOrder("alpha");
    setDateFilter("all");
    setActiveCategory("notFollowingBack");
    setSnapshotNotice(null);
    scrollToUpload();
    queueMicrotask(() =>
      uploadDropzoneRef.current?.openFilePicker("zipOrJson"),
    );
  }, [scrollToUpload]);

  const handleFiles = useCallback(async (files: File[]) => {
    setBusy(true);
    setError(null);
    setParsedExport(null);
    setCompare(null);
    setSnapshotNotice(null);
    try {
      const result = await parseInstagramExportFromFiles(files);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      const compared = compareFollowLists(
        result.followingUsernames,
        result.followerUsernames,
        result.followingTimestamps,
        result.followerTimestamps,
        result.pendingRequestUsernames,
        result.pendingRequestTimestamps,
        result.recentlyUnfollowedUsernames,
        result.recentlyUnfollowedTimestamps,
      );
      setParsedExport(result);
      setCompare(compared);
      setActiveCategory("notFollowingBack");
      setSearch("");
      setSortOrder("alpha");
      setDateFilter("all");
    } catch {
      setError(
        "Something went wrong while reading your files. Try again with a fresh export.",
      );
    } finally {
      setBusy(false);
    }
  }, []);

  const handleToggleWhitelist = useCallback((username: string) => {
    setWhitelistArr((prev) => {
      const next = prev.includes(username)
        ? prev.filter((u) => u !== username)
        : [...prev, username];
      saveWhitelist(next);
      return next;
    });
  }, []);

  const handleClearWhitelist = useCallback(() => {
    setWhitelistArr([]);
    saveWhitelist([]);
  }, []);

  const handleExportWhitelist = useCallback(() => {
    downloadJsonFile(
      `followback-whitelist-${formatLocalDateStamp()}.json`,
      { whitelist: whitelistArr },
    );
  }, [whitelistArr]);

  const handleImportWhitelistFile = useCallback(async (file: File) => {
    try {
      const text = await file.text();
      const parsed = parseWhitelistJson(text);
      if (!parsed) {
        setError("Could not read that whitelist JSON file.");
        return;
      }
      setWhitelistArr((prev) => {
        const merged = [...new Set([...prev, ...parsed])];
        saveWhitelist(merged);
        return merged;
      });
    } catch {
      setError("Could not read that whitelist JSON file.");
    }
  }, []);

  const handleToggleReviewed = useCallback((username: string) => {
    setReviewedArr((prev) => {
      const next = prev.includes(username)
        ? prev.filter((u) => u !== username)
        : [...prev, username];
      saveReviewed(next);
      return next;
    });
  }, []);

  const handleMarkReviewed = useCallback((username: string) => {
    setReviewedArr((prev) => {
      if (prev.includes(username)) return prev;
      const next = [...prev, username];
      saveReviewed(next);
      return next;
    });
  }, []);

  const handleResetReviewed = useCallback(() => {
    setReviewedArr([]);
    saveReviewed([]);
    setHideReviewed(false);
  }, []);

  const handleSaveSnapshot = useCallback(() => {
    if (!parsedExport) return;
    const snap: SavedSnapshot = {
      version: 1,
      savedAt: Date.now(),
      followingUsernames: parsedExport.followingUsernames,
      followerUsernames: parsedExport.followerUsernames,
      followingTimestamps: parsedExport.followingTimestamps,
      followerTimestamps: parsedExport.followerTimestamps,
    };
    saveSnapshot(snap);
    setSavedSnapshot(snap);
    setSnapshotNotice("Baseline snapshot saved locally in your browser.");
  }, [parsedExport]);

  const handleClearSnapshot = useCallback(() => {
    clearSnapshot();
    setSavedSnapshot(null);
    setSnapshotNotice("Baseline snapshot cleared.");
    setActiveCategory((prev) =>
      prev === "lostFollowers" ||
      prev === "newFollowers" ||
      prev === "unfollowedByYou"
        ? "notFollowingBack"
        : prev,
    );
  }, []);

  const handleExportSnapshot = useCallback(() => {
    if (!savedSnapshot) return;
    downloadJsonFile(
      `followback-snapshot-${formatLocalDateStamp()}.json`,
      savedSnapshot,
    );
  }, [savedSnapshot]);

  const handleImportSnapshotFile = useCallback(async (file: File) => {
    try {
      const text = await file.text();
      const snap = parseSnapshotJson(text);
      if (!snap) {
        setSnapshotNotice("Invalid snapshot JSON file.");
        return;
      }
      saveSnapshot(snap);
      setSavedSnapshot(snap);
      setSnapshotNotice("Baseline snapshot imported and active.");
    } catch {
      setSnapshotNotice("Could not read snapshot file.");
    }
  }, []);

  const deletedCount = useMemo(() => {
    if (!compare) return 0;
    const deleted = new Set<string>();
    for (const list of [
      compare.followingAccounts,
      compare.followerAccounts,
      compare.pendingRequestAccounts,
      compare.recentlyUnfollowedAccounts,
    ]) {
      for (const a of list) {
        if (isDeletedInstagramAccount(a.username)) deleted.add(a.username);
      }
    }
    return deleted.size;
  }, [compare]);

  const snapshotDiff = useMemo(() => {
    if (!parsedExport || !savedSnapshot) return null;
    return diffWithSnapshot(parsedExport, savedSnapshot);
  }, [parsedExport, savedSnapshot]);

  // Apply the hideDeleted filter consistently across all category buckets and stats.
  const visibleBuckets = useMemo(() => {
    if (!compare) return null;
    const keepAccount = (a: FollowAccount) =>
      !hideDeleted || !isDeletedInstagramAccount(a.username);

    return {
      following: compare.followingAccounts.filter(keepAccount),
      followers: compare.followerAccounts.filter(keepAccount),
      notFollowingBack: compare.notFollowingBackAccounts.filter(keepAccount),
      peopleYouDontFollowBack:
        compare.peopleYouDontFollowBackAccounts.filter(keepAccount),
      mutuals: compare.mutualAccounts.filter(keepAccount),
      pendingRequests: compare.pendingRequestAccounts.filter(keepAccount),
      recentlyUnfollowed: compare.recentlyUnfollowedAccounts.filter(keepAccount),
      lostFollowers: (snapshotDiff?.lostFollowers ?? []).filter(keepAccount),
      newFollowers: (snapshotDiff?.newFollowers ?? []).filter(keepAccount),
      unfollowedByYou: (snapshotDiff?.unfollowedByYou ?? []).filter(keepAccount),
    };
  }, [compare, snapshotDiff, hideDeleted]);

  const insights = useMemo(() => {
    if (!visibleBuckets) return null;
    return computeExportInsights({
      followingAccounts: visibleBuckets.following,
      followerAccounts: visibleBuckets.followers,
      mutualAccounts: visibleBuckets.mutuals,
    });
  }, [visibleBuckets]);

  const keptInNotFollowingBack = useMemo(() => {
    if (!visibleBuckets) return 0;
    return visibleBuckets.notFollowingBack.filter((a) =>
      whitelistSet.has(a.username),
    ).length;
  }, [visibleBuckets, whitelistSet]);

  const activeList = useMemo(() => {
    if (!visibleBuckets) return [];
    const base = visibleBuckets[activeCategory];
    if (activeCategory === "notFollowingBack" && !showKept) {
      return base.filter((a) => !whitelistSet.has(a.username));
    }
    return base;
  }, [visibleBuckets, activeCategory, showKept, whitelistSet]);

  const reviewedInActiveCount = useMemo(
    () => activeList.filter((a) => reviewedSet.has(a.username)).length,
    [activeList, reviewedSet],
  );

  const filteredList = useMemo(() => {
    const q = search.trim().toLowerCase();
    const nowSec = Math.floor(Date.now() / 1000);

    const filtered = activeList.filter((account) => {
      if (q && !account.username.includes(q)) return false;
      if (hideReviewed && reviewedSet.has(account.username)) return false;
      if (dateFilter !== "all") {
        const ts = getCategoryTimestamp(account, activeCategory);
        if (!matchesDateFilter(ts, dateFilter, nowSec)) return false;
      }
      return true;
    });

    return sortAccounts(filtered, activeCategory, sortOrder);
  }, [
    activeList,
    search,
    hideReviewed,
    reviewedSet,
    dateFilter,
    activeCategory,
    sortOrder,
  ]);

  const dateStamp = formatLocalDateStamp();

  const csvRows: CsvRow[] = useMemo(
    () =>
      filteredList.map((account) => ({
        username: account.username,
        category: CATEGORY_LABELS[activeCategory],
        youFollowedAt: account.youFollowedAt,
        followedYouAt: account.followedYouAt,
        eventAt: account.eventAt,
      })),
    [filteredList, activeCategory],
  );

  const allCategoryCsvRows: CsvRow[] = useMemo(() => {
    if (!visibleBuckets) return [];
    const categoriesToExport: ResultCategoryId[] = [
      "following",
      "followers",
      "notFollowingBack",
      "peopleYouDontFollowBack",
      "mutuals",
      ...(visibleBuckets.pendingRequests.length > 0
        ? (["pendingRequests"] as ResultCategoryId[])
        : []),
      ...(visibleBuckets.recentlyUnfollowed.length > 0
        ? (["recentlyUnfollowed"] as ResultCategoryId[])
        : []),
      ...(snapshotDiff
        ? ([
            "lostFollowers",
            "newFollowers",
            "unfollowedByYou",
          ] as ResultCategoryId[])
        : []),
    ];

    return categoriesToExport.flatMap((cat) =>
      visibleBuckets[cat].map((account) => ({
        username: account.username,
        category: CATEGORY_LABELS[cat],
        youFollowedAt: account.youFollowedAt,
        followedYouAt: account.followedYouAt,
        eventAt: account.eventAt,
      })),
    );
  }, [visibleBuckets, snapshotDiff]);

  const handleCopyVisible = useCallback(async () => {
    if (filteredList.length === 0) return;
    const text = filteredList.map((a) => `@${a.username}`).join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Clipboard access was blocked by your browser.");
    }
  }, [filteredList]);

  const emptyMessages: Record<ResultCategoryId, string> = {
    following: "No accounts in this list.",
    followers: "No accounts in this list.",
    notFollowingBack:
      keptInNotFollowingBack > 0 && !showKept
        ? `All remaining accounts are in your Keep list (${keptInNotFollowingBack}).`
        : "Everyone you follow follows you back.",
    peopleYouDontFollowBack: "You follow everyone who follows you.",
    mutuals: "No mutual follows found.",
    pendingRequests: "No pending follow requests found in this export.",
    recentlyUnfollowed: "No recently unfollowed accounts found in this export.",
    lostFollowers: "No lost followers since your saved baseline snapshot.",
    newFollowers: "No new followers since your saved baseline snapshot.",
    unfollowedByYou:
      "You have not unfollowed anyone since your saved baseline snapshot.",
  };

  const categoryHeading = CATEGORY_LABELS[activeCategory];
  const activeCsvFilename = `${CATEGORY_FILE_SLUGS[activeCategory]}-${dateStamp}.csv`;
  const allCsvFilename = `followback-all-categories-${dateStamp}.csv`;
  const hasActiveFilter =
    Boolean(search.trim()) || dateFilter !== "all" || hideReviewed;

  return (
    <div className="flex flex-1 flex-col bg-zinc-100 dark:bg-zinc-950">
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-8 px-4 py-10 sm:px-6 lg:py-14">
        <header className="space-y-3">
          <h1 className="text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
            @ FollowBack Checker
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
            Compare your{" "}
            <strong className="font-medium text-zinc-800 dark:text-zinc-200">
              Following &amp; Followers
            </strong>{" "}
            lists from Meta&apos;s official export.{" "}
            <button
              type="button"
              onClick={() => setGuideOpen(true)}
              className="font-medium text-indigo-600 underline-offset-2 hover:underline dark:text-indigo-400"
            >
              How to export your data
            </button>
          </p>
          <PrivacyBanner />
        </header>

        <section
          id="upload-section"
          className="space-y-4 rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900"
        >
          <UploadDropzone
            ref={uploadDropzoneRef}
            onFiles={handleFiles}
            disabled={busy}
          />
          {busy && (
            <p className="text-center text-sm text-zinc-500 dark:text-zinc-400">
              Reading export…
            </p>
          )}
        </section>

        {error && (
          <div
            className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-100"
            role="alert"
          >
            <div className="whitespace-pre-wrap">{error}</div>
            <div className="mt-4 border-t border-red-200/80 pt-3 dark:border-red-800/60">
              <p className="mb-2 text-red-950 dark:text-red-50">
                <span className="font-medium">
                  Need help exporting your Instagram data?
                </span>{" "}
                <button
                  type="button"
                  onClick={() => setGuideOpen(true)}
                  className="font-semibold text-indigo-700 underline underline-offset-2 hover:text-indigo-600 dark:text-indigo-300 dark:hover:text-indigo-200"
                >
                  View guide
                </button>
              </p>
            </div>
          </div>
        )}

        <ExportGuideModal
          open={guideOpen}
          onClose={() => setGuideOpen(false)}
          onZipReady={() => afterGuideClosePickFiles("zipOrJson")}
          onJsonFilesReady={() => afterGuideClosePickFiles("json")}
        />

        {compare && visibleBuckets && insights && (
          <section className="space-y-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">
                  Results
                </h2>
                {deletedCount > 0 && (
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 shadow-sm dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300">
                    <input
                      type="checkbox"
                      checked={hideDeleted}
                      onChange={(e) => setHideDeleted(e.target.checked)}
                      className="h-3.5 w-3.5 rounded border-zinc-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    Hide deleted accounts ({deletedCount.toLocaleString()})
                  </label>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <ExportCsvButton
                  rows={allCategoryCsvRows}
                  filename={allCsvFilename}
                  label="Export All CSV"
                  variant="secondary"
                />
                <button
                  type="button"
                  onClick={resetForNewUpload}
                  className="inline-flex items-center justify-center rounded-lg border border-indigo-600 bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-sm transition-colors hover:bg-indigo-500 dark:border-indigo-500 dark:bg-indigo-500 dark:hover:bg-indigo-400"
                >
                  Upload New Export
                </button>
              </div>
            </div>

            <InsightsBar
              insights={insights}
              savedSnapshot={savedSnapshot}
              onSaveSnapshot={handleSaveSnapshot}
              onClearSnapshot={handleClearSnapshot}
              onExportSnapshot={handleExportSnapshot}
              onImportSnapshotFile={handleImportSnapshotFile}
              snapshotNotice={snapshotNotice}
            />

            <SummaryCounts
              totalFollowing={visibleBuckets.following.length}
              totalFollowers={visibleBuckets.followers.length}
              notFollowingBack={
                showKept
                  ? visibleBuckets.notFollowingBack.length
                  : visibleBuckets.notFollowingBack.length -
                    keptInNotFollowingBack
              }
              peopleYouDontFollowBack={
                visibleBuckets.peopleYouDontFollowBack.length
              }
              mutuals={visibleBuckets.mutuals.length}
              pendingRequests={visibleBuckets.pendingRequests.length}
              recentlyUnfollowed={visibleBuckets.recentlyUnfollowed.length}
              diffCounts={
                snapshotDiff
                  ? {
                      lostFollowers: visibleBuckets.lostFollowers.length,
                      newFollowers: visibleBuckets.newFollowers.length,
                      unfollowedByYou: visibleBuckets.unfollowedByYou.length,
                    }
                  : null
              }
              selectedCategory={activeCategory}
              onSelect={setActiveCategory}
            />

            <div className="space-y-4 rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-50">
                    {categoryHeading}
                  </h3>
                  <p className="mt-0.5 text-sm text-zinc-500 dark:text-zinc-400">
                    {activeList.length.toLocaleString()}{" "}
                    {activeList.length === 1 ? "account" : "accounts"}
                    {activeCategory === "notFollowingBack" &&
                      keptInNotFollowingBack > 0 &&
                      !showKept && (
                        <span>
                          {" "}
                          · {keptInNotFollowingBack.toLocaleString()} kept
                          hidden
                        </span>
                      )}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={filteredList.length === 0}
                    onClick={handleCopyVisible}
                    className="inline-flex items-center justify-center rounded-lg border border-zinc-300 bg-white px-3.5 py-2 text-sm font-medium text-zinc-800 shadow-sm transition-colors hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
                  >
                    {copied ? "Copied!" : "Copy List"}
                  </button>
                  <ExportCsvButton
                    rows={csvRows}
                    filename={activeCsvFilename}
                    label="Export CSV"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                <label className="flex flex-col gap-1 text-sm sm:col-span-6">
                  <span className="font-medium text-zinc-700 dark:text-zinc-300">
                    Search
                  </span>
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Filter by username…"
                    className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-zinc-900 placeholder:text-zinc-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                  />
                </label>

                <label className="flex flex-col gap-1 text-sm sm:col-span-3">
                  <span className="font-medium text-zinc-700 dark:text-zinc-300">
                    Date range
                  </span>
                  <select
                    value={dateFilter}
                    onChange={(e) =>
                      setDateFilter(e.target.value as DateFilter)
                    }
                    className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-zinc-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                  >
                    <option value="all">All dates</option>
                    <option value="last30d">Last 30 days</option>
                    <option value="last6m">Last 6 months</option>
                    <option value="last1y">Last 1 year</option>
                    <option value="older6m">Older than 6 months</option>
                    <option value="older1y">Older than 1 year</option>
                    <option value="unknown">Unknown date</option>
                  </select>
                </label>

                <label className="flex flex-col gap-1 text-sm sm:col-span-3">
                  <span className="font-medium text-zinc-700 dark:text-zinc-300">
                    Sort by
                  </span>
                  <select
                    value={sortOrder}
                    onChange={(e) => setSortOrder(e.target.value as SortOrder)}
                    className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-zinc-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                  >
                    <option value="alpha">Username (A–Z)</option>
                    <option value="newest">Newest first</option>
                    <option value="oldest">Oldest first</option>
                  </select>
                </label>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-y border-zinc-100 py-2.5 text-xs dark:border-zinc-800">
                <div className="flex flex-wrap items-center gap-4">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-zinc-700 dark:text-zinc-300">
                    <input
                      type="checkbox"
                      checked={hideReviewed}
                      onChange={(e) => setHideReviewed(e.target.checked)}
                      className="h-3.5 w-3.5 rounded border-zinc-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    Hide reviewed ({reviewedInActiveCount.toLocaleString()})
                  </label>

                  {reviewedArr.length > 0 && (
                    <button
                      type="button"
                      onClick={handleResetReviewed}
                      className="font-medium text-zinc-500 underline-offset-2 hover:text-zinc-800 hover:underline dark:text-zinc-400 dark:hover:text-zinc-200"
                    >
                      Reset reviewed ({reviewedArr.length.toLocaleString()})
                    </button>
                  )}

                  {activeCategory === "notFollowingBack" && (
                    <label className="inline-flex cursor-pointer items-center gap-1.5 text-zinc-700 dark:text-zinc-300">
                      <input
                        type="checkbox"
                        checked={showKept}
                        onChange={(e) => setShowKept(e.target.checked)}
                        className="h-3.5 w-3.5 rounded border-zinc-300 text-indigo-600 focus:ring-indigo-500"
                      />
                      Show kept ({keptInNotFollowingBack.toLocaleString()})
                    </label>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 text-zinc-500 dark:text-zinc-400">
                  <span>Keep list ({whitelistArr.length}):</span>
                  <button
                    type="button"
                    onClick={() => whitelistInputRef.current?.click()}
                    className="font-medium text-indigo-600 hover:underline dark:text-indigo-400"
                  >
                    Import
                  </button>
                  {whitelistArr.length > 0 && (
                    <>
                      <span>·</span>
                      <button
                        type="button"
                        onClick={handleExportWhitelist}
                        className="font-medium text-indigo-600 hover:underline dark:text-indigo-400"
                      >
                        Export
                      </button>
                      <span>·</span>
                      <button
                        type="button"
                        onClick={handleClearWhitelist}
                        className="font-medium text-red-600 hover:underline dark:text-red-400"
                      >
                        Clear
                      </button>
                    </>
                  )}
                  <input
                    ref={whitelistInputRef}
                    type="file"
                    accept=".json,application/json"
                    className="sr-only"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) handleImportWhitelistFile(file);
                      e.target.value = "";
                    }}
                  />
                </div>
              </div>

              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Showing {filteredList.length.toLocaleString()} of{" "}
                {activeList.length.toLocaleString()} in {categoryHeading}
                {hasActiveFilter ? " (filtered)" : ""}. Export CSV downloads{" "}
                <code className="text-[11px]">{activeCsvFilename}</code>.
              </p>

              <UsernameList
                key={`${activeCategory}-${search}-${sortOrder}-${dateFilter}-${hideReviewed}-${showKept}-${hideDeleted}`}
                accounts={filteredList}
                category={activeCategory}
                whitelist={whitelistSet}
                reviewed={reviewedSet}
                onToggleWhitelist={handleToggleWhitelist}
                onToggleReviewed={handleToggleReviewed}
                onMarkReviewed={handleMarkReviewed}
                emptyMessage={
                  hasActiveFilter
                    ? "No accounts match your current filters."
                    : emptyMessages[activeCategory]
                }
              />
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
