"use client";

import { ExportCsvButton } from "@/components/ExportCsvButton";
import { ExportGuideModal } from "@/components/ExportGuideModal";
import { InsightsBar } from "@/components/InsightsBar";
import { PrivacyBanner } from "@/components/PrivacyBanner";
import { SnapshotCompareBar } from "@/components/SnapshotCompareBar";
import { SummaryCounts } from "@/components/SummaryCounts";
import {
  UploadDropzone,
  type UploadDropzoneHandle,
} from "@/components/UploadDropzone";
import { UsernameList } from "@/components/UsernameList";
import type { FollowAccount } from "@/lib/compare-follow-lists";
import {
  compareFollowLists,
  computeExportInsights,
} from "@/lib/compare-follow-lists";
import type { CsvRow } from "@/lib/csv";
import type {
  InstagramParseSuccess,
  ParsedZipEntry,
} from "@/lib/instagram-export";
import {
  parseInstagramExportFromFiles,
  parseMultipleZipExports,
} from "@/lib/instagram-export";
import {
  formatLocalDateStamp,
  formatShortDate,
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
  areSnapshotsIdentical,
  clearAllSnapshots,
  createSnapshot,
  diffWithSnapshot,
  downloadJsonFile,
  loadAutoSavePreference,
  loadReviewed,
  loadSnapshots,
  loadWhitelist,
  parseSnapshotsBackupJson,
  parseWhitelistJson,
  saveAutoSavePreference,
  saveReviewed,
  saveSnapshots,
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

function isDiffCategory(cat: ResultCategoryId): boolean {
  return (
    cat === "lostFollowers" ||
    cat === "newFollowers" ||
    cat === "newlyFollowed" ||
    cat === "unfollowedByYou"
  );
}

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
    case "newlyFollowed":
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

  // Single-upload state
  const [singleExport, setSingleExport] =
    useState<InstagramParseSuccess | null>(null);

  // Multi-ZIP comparison state
  const [multiZips, setMultiZips] = useState<ParsedZipEntry[]>([]);
  const [multiBaselineId, setMultiBaselineId] = useState<string | null>(null);
  const [multiTargetId, setMultiTargetId] = useState<string | null>(null);

  // Persistent browser history state
  const [historySnapshots, setHistorySnapshots] = useState<SavedSnapshot[]>([]);
  const [selectedHistoryBaselineId, setSelectedHistoryBaselineId] = useState<
    string | null
  >(null);
  const [autoSaveEnabled, setAutoSaveEnabled] = useState(true);
  const [snapshotNotice, setSnapshotNotice] = useState<string | null>(null);

  // Filters & review state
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
  const [copied, setCopied] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);

  const uploadDropzoneRef = useRef<UploadDropzoneHandle>(null);
  const whitelistInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setWhitelistArr(loadWhitelist());
    setReviewedArr(loadReviewed());
    setHistorySnapshots(loadSnapshots());
    setAutoSaveEnabled(loadAutoSavePreference());
  }, []);

  const whitelistSet = useMemo(() => new Set(whitelistArr), [whitelistArr]);
  const reviewedSet = useMemo(() => new Set(reviewedArr), [reviewedArr]);

  const isMultiZipMode = multiZips.length >= 2;

  const activeExport: InstagramParseSuccess | null = useMemo(() => {
    if (isMultiZipMode) {
      const target =
        multiZips.find((z) => z.id === multiTargetId) ??
        multiZips[multiZips.length - 1];
      return target?.data ?? null;
    }
    return singleExport;
  }, [isMultiZipMode, multiZips, multiTargetId, singleExport]);

  const compare = useMemo(() => {
    if (!activeExport) return null;
    return compareFollowLists(
      activeExport.followingUsernames,
      activeExport.followerUsernames,
      activeExport.followingTimestamps,
      activeExport.followerTimestamps,
      activeExport.pendingRequestUsernames,
      activeExport.pendingRequestTimestamps,
      activeExport.recentlyUnfollowedUsernames,
      activeExport.recentlyUnfollowedTimestamps,
    );
  }, [activeExport]);

  const activeBaseline = useMemo(() => {
    if (isMultiZipMode) {
      const base = multiZips.find((z) => z.id === multiBaselineId);
      const target = multiZips.find((z) => z.id === multiTargetId);
      if (!base || !target || base.id === target.id) return null;
      return {
        label: `${formatShortDate(base.exportDateMs) || base.fileName} → ${formatShortDate(target.exportDateMs) || target.fileName}`,
        data: base.data,
      };
    }

    if (!selectedHistoryBaselineId || !activeExport) return null;
    const snap = historySnapshots.find(
      (s) => s.id === selectedHistoryBaselineId,
    );
    if (!snap) return null;
    const currentLabel =
      formatShortDate(activeExport.exportDateMs ?? Date.now()) || "Current";
    return {
      label: `${snap.label} → ${currentLabel}`,
      data: snap,
    };
  }, [
    isMultiZipMode,
    multiZips,
    multiBaselineId,
    multiTargetId,
    selectedHistoryBaselineId,
    historySnapshots,
    activeExport,
  ]);

  const snapshotDiff = useMemo(() => {
    if (!activeExport || !activeBaseline) return null;
    return diffWithSnapshot(activeExport, activeBaseline.data);
  }, [activeExport, activeBaseline]);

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
    setSingleExport(null);
    setMultiZips([]);
    setMultiBaselineId(null);
    setMultiTargetId(null);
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

  const handleFiles = useCallback(
    async (files: File[]) => {
      setBusy(true);
      setError(null);
      setSnapshotNotice(null);
      try {
        const zipFiles = files.filter((f) =>
          f.name.toLowerCase().endsWith(".zip"),
        );

        // Multi-ZIP upload: parse each ZIP independently & build chronological diff
        if (zipFiles.length >= 2) {
          const { parsed, errors } = await parseMultipleZipExports(zipFiles);
          if (parsed.length === 0) {
            setError(
              errors
                .map((e) => `${e.fileName}: ${e.message}`)
                .join("\n\n") || "Could not read any of the uploaded ZIP files.",
            );
            return;
          }

          if (parsed.length === 1) {
            setSingleExport(parsed[0].data);
            setMultiZips([]);
            setMultiBaselineId(null);
            setMultiTargetId(null);
            if (errors.length > 0) {
              setError(
                `Some ZIP files could not be read:\n${errors
                  .map((e) => `• ${e.fileName}: ${e.message}`)
                  .join("\n")}`,
              );
            }
            return;
          }

          const newest = parsed[parsed.length - 1];
          const previous = parsed[parsed.length - 2];

          setSingleExport(newest.data);
          setMultiZips(parsed);
          setMultiBaselineId(previous.id);
          setMultiTargetId(newest.id);
          setActiveCategory("lostFollowers");
          setSearch("");
          setSortOrder("alpha");
          setDateFilter("all");

          if (errors.length > 0) {
            setError(
              `Loaded ${parsed.length} ZIPs, skipped ${errors.length}:\n${errors
                .map((e) => `• ${e.fileName}: ${e.message}`)
                .join("\n")}`,
            );
          } else {
            setSnapshotNotice(
              `Loaded ${parsed.length} ZIP exports in chronological order. Comparing ${formatShortDate(previous.exportDateMs)} → ${formatShortDate(newest.exportDateMs)}.`,
            );
          }
          return;
        }

        // Single ZIP or loose JSON files
        const result = await parseInstagramExportFromFiles(files);
        if (!result.ok) {
          setError(result.message);
          return;
        }

        setMultiZips([]);
        setMultiBaselineId(null);
        setMultiTargetId(null);
        setSingleExport(result);
        setSearch("");
        setSortOrder("alpha");
        setDateFilter("all");

        const existingHistory = loadSnapshots();

        // Pick the most recent snapshot that differs from this upload as the comparison baseline
        const previousDistinct = [...existingHistory]
          .reverse()
          .find((s) => !areSnapshotsIdentical(s, result));

        const latestSaved = existingHistory[existingHistory.length - 1];
        const isDuplicateOfLatest =
          latestSaved && areSnapshotsIdentical(latestSaved, result);

        let updatedHistory = existingHistory;

        if (autoSaveEnabled && !isDuplicateOfLatest) {
          const newSnap = createSnapshot({
            followingUsernames: result.followingUsernames,
            followerUsernames: result.followerUsernames,
            followingTimestamps: result.followingTimestamps,
            followerTimestamps: result.followerTimestamps,
            savedAt: result.exportDateMs ?? Date.now(),
            sourceName: result.sourceName,
          });
          const saveRes = saveSnapshots([...existingHistory, newSnap]);
          updatedHistory = saveRes.stored;
          setHistorySnapshots(updatedHistory);
        } else {
          setHistorySnapshots(existingHistory);
        }

        if (previousDistinct) {
          setSelectedHistoryBaselineId(previousDistinct.id);
          setActiveCategory("lostFollowers");
          setSnapshotNotice(
            isDuplicateOfLatest
              ? `Auto-comparing against earlier snapshot (${previousDistinct.label}).`
              : autoSaveEnabled
                ? `Saved this export to browser history and compared it against ${previousDistinct.label}.`
                : `Comparing against saved snapshot (${previousDistinct.label}).`,
          );
        } else {
          setSelectedHistoryBaselineId(null);
          setActiveCategory("notFollowingBack");
          setSnapshotNotice(
            isDuplicateOfLatest
              ? "Matches your latest saved snapshot — no follower or following changes detected."
              : autoSaveEnabled
                ? "Saved to browser history. Upload a newer export anytime (e.g., in 2 days) to automatically see who unfollowed or followed you."
                : "Click Save Snapshot to store this export for future comparison.",
          );
        }
      } catch {
        setError(
          "Something went wrong while reading your files. Try again with a fresh export.",
        );
      } finally {
        setBusy(false);
      }
    },
    [autoSaveEnabled],
  );

  const handleAddMoreZips = useCallback(
    async (files: File[]) => {
      const zipFiles = files.filter((f) =>
        f.name.toLowerCase().endsWith(".zip"),
      );
      if (zipFiles.length === 0) return;

      setBusy(true);
      setError(null);
      try {
        const { parsed, errors } = await parseMultipleZipExports(zipFiles);
        if (errors.length > 0) {
          setError(
            errors.map((e) => `• ${e.fileName}: ${e.message}`).join("\n"),
          );
        }
        if (parsed.length === 0) return;

        // Combine existing multiZips (or currently loaded singleExport) with the new ZIPs
        const seed: ParsedZipEntry[] =
          multiZips.length > 0
            ? multiZips
            : singleExport
              ? [
                  {
                    id: `current_${singleExport.exportDateMs ?? Date.now()}`,
                    fileName: singleExport.sourceName ?? "Current export",
                    label: `${formatShortDate(singleExport.exportDateMs ?? Date.now()) || "Current"} (${singleExport.sourceName ?? "Current export"})`,
                    exportDateMs: singleExport.exportDateMs ?? Date.now(),
                    data: singleExport,
                  },
                ]
              : [];

        const combined = [...seed, ...parsed].sort((a, b) => {
          if (a.exportDateMs !== b.exportDateMs) {
            return a.exportDateMs - b.exportDateMs;
          }
          return a.fileName.localeCompare(b.fileName);
        });

        setMultiZips(combined);
        if (combined.length >= 2) {
          const newest = combined[combined.length - 1];
          const previous = combined[combined.length - 2];
          setMultiBaselineId(previous.id);
          setMultiTargetId(newest.id);
          setActiveCategory("lostFollowers");
          setSnapshotNotice(
            `Now comparing ${combined.length} ZIP exports chronologically.`,
          );
        }
      } finally {
        setBusy(false);
      }
    },
    [multiZips, singleExport],
  );

  const handleSaveCurrentSnapshot = useCallback(() => {
    if (!activeExport) return;
    const latest = historySnapshots[historySnapshots.length - 1];
    if (latest && areSnapshotsIdentical(latest, activeExport)) {
      setSnapshotNotice("This export is already saved as your latest snapshot.");
      return;
    }

    const snap = createSnapshot({
      followingUsernames: activeExport.followingUsernames,
      followerUsernames: activeExport.followerUsernames,
      followingTimestamps: activeExport.followingTimestamps,
      followerTimestamps: activeExport.followerTimestamps,
      savedAt: Date.now(),
      sourceName: activeExport.sourceName,
    });

    const res = saveSnapshots([...historySnapshots, snap]);
    setHistorySnapshots(res.stored);
    setSnapshotNotice(
      res.ok
        ? "Snapshot saved locally in your browser."
        : "Browser storage is full. Export and clear old history to free space.",
    );
  }, [activeExport, historySnapshots]);

  const handleSaveMultiZipsToHistory = useCallback(() => {
    if (multiZips.length === 0) return;
    const next = [...historySnapshots];
    let added = 0;

    for (const z of multiZips) {
      const alreadyExists = next.some((s) => areSnapshotsIdentical(s, z.data));
      if (alreadyExists) continue;
      next.push(
        createSnapshot({
          followingUsernames: z.data.followingUsernames,
          followerUsernames: z.data.followerUsernames,
          followingTimestamps: z.data.followingTimestamps,
          followerTimestamps: z.data.followerTimestamps,
          savedAt: z.exportDateMs,
          sourceName: z.fileName,
          label: z.label,
        }),
      );
      added += 1;
    }

    const res = saveSnapshots(next);
    setHistorySnapshots(res.stored);
    setSnapshotNotice(
      added > 0
        ? `Saved ${added} new snapshot${added === 1 ? "" : "s"} to browser history.`
        : "All uploaded ZIPs are already present in your saved history.",
    );
  }, [multiZips, historySnapshots]);

  const handleDeleteHistorySnapshot = useCallback(
    (id: string) => {
      const remaining = historySnapshots.filter((s) => s.id !== id);
      const res = saveSnapshots(remaining);
      setHistorySnapshots(res.stored);
      if (selectedHistoryBaselineId === id) {
        setSelectedHistoryBaselineId(null);
        setActiveCategory((prev) =>
          isDiffCategory(prev) ? "notFollowingBack" : prev,
        );
      }
      setSnapshotNotice("Deleted selected snapshot from browser history.");
    },
    [historySnapshots, selectedHistoryBaselineId],
  );

  const handleClearAllHistory = useCallback(() => {
    clearAllSnapshots();
    setHistorySnapshots([]);
    setSelectedHistoryBaselineId(null);
    setActiveCategory((prev) =>
      isDiffCategory(prev) ? "notFollowingBack" : prev,
    );
    setSnapshotNotice("Cleared all saved browser snapshots.");
  }, []);

  const handleExportHistory = useCallback(() => {
    if (historySnapshots.length === 0) return;
    downloadJsonFile(
      `followback-history-${formatLocalDateStamp()}.json`,
      { snapshots: historySnapshots },
    );
  }, [historySnapshots]);

  const handleImportHistoryFile = useCallback(
    async (file: File) => {
      try {
        const text = await file.text();
        const imported = parseSnapshotsBackupJson(text);
        if (!imported) {
          setSnapshotNotice("Invalid snapshot/history JSON file.");
          return;
        }
        const merged = [...historySnapshots];
        let added = 0;
        for (const snap of imported) {
          if (merged.some((existing) => existing.id === snap.id)) continue;
          merged.push(snap);
          added += 1;
        }
        const res = saveSnapshots(merged);
        setHistorySnapshots(res.stored);
        if (imported.length > 0 && !selectedHistoryBaselineId) {
          setSelectedHistoryBaselineId(imported[imported.length - 1].id);
        }
        setSnapshotNotice(
          `Imported ${added} snapshot${added === 1 ? "" : "s"} into browser history.`,
        );
      } catch {
        setSnapshotNotice("Could not read history JSON file.");
      }
    },
    [historySnapshots, selectedHistoryBaselineId],
  );

  const handleToggleAutoSave = useCallback((enabled: boolean) => {
    setAutoSaveEnabled(enabled);
    saveAutoSavePreference(enabled);
  }, []);

  const handleExitMultiZipMode = useCallback(() => {
    const target =
      multiZips.find((z) => z.id === multiTargetId) ??
      multiZips[multiZips.length - 1];
    if (target) setSingleExport(target.data);
    setMultiZips([]);
    setMultiBaselineId(null);
    setMultiTargetId(null);
    setActiveCategory((prev) =>
      isDiffCategory(prev) && !selectedHistoryBaselineId
        ? "notFollowingBack"
        : prev,
    );
  }, [multiZips, multiTargetId, selectedHistoryBaselineId]);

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
      newlyFollowed: (snapshotDiff?.newlyFollowed ?? []).filter(keepAccount),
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
            "newlyFollowed",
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
    lostFollowers: "No lost followers between these two exports.",
    newFollowers: "No new followers between these two exports.",
    newlyFollowed: "No newly followed accounts between these two exports.",
    unfollowedByYou: "You did not unfollow anyone between these two exports.",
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
            lists from Meta&apos;s official export, or upload multiple ZIPs to
            track changes over time.{" "}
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
          {!compare && historySnapshots.length > 0 && (
            <p className="text-center text-xs text-zinc-500 dark:text-zinc-400">
              {historySnapshots.length} saved{" "}
              {historySnapshots.length === 1 ? "snapshot" : "snapshots"} stored
              locally (latest:{" "}
              <strong className="font-medium text-zinc-700 dark:text-zinc-300">
                {historySnapshots[historySnapshots.length - 1].label}
              </strong>
              ). Upload a new ZIP to see what changed.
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

            <InsightsBar insights={insights} />

            <SnapshotCompareBar
              historySnapshots={historySnapshots}
              selectedHistoryBaselineId={selectedHistoryBaselineId}
              autoSaveEnabled={autoSaveEnabled}
              onToggleAutoSave={handleToggleAutoSave}
              onSelectHistoryBaseline={(id) => {
                setSelectedHistoryBaselineId(id);
                if (!id && isDiffCategory(activeCategory)) {
                  setActiveCategory("notFollowingBack");
                }
              }}
              onSaveCurrentSnapshot={handleSaveCurrentSnapshot}
              onDeleteHistorySnapshot={handleDeleteHistorySnapshot}
              onClearAllHistory={handleClearAllHistory}
              onExportHistory={handleExportHistory}
              onImportHistoryFile={handleImportHistoryFile}
              multiZips={multiZips}
              multiBaselineId={multiBaselineId}
              multiTargetId={multiTargetId}
              onSelectMultiBaseline={setMultiBaselineId}
              onSelectMultiTarget={setMultiTargetId}
              onAddMoreZips={handleAddMoreZips}
              onSaveMultiZipsToHistory={handleSaveMultiZipsToHistory}
              onExitMultiZipMode={handleExitMultiZipMode}
              notice={snapshotNotice}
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
              diffLabel={activeBaseline?.label ?? null}
              diffCounts={
                snapshotDiff
                  ? {
                      lostFollowers: visibleBuckets.lostFollowers.length,
                      newFollowers: visibleBuckets.newFollowers.length,
                      newlyFollowed: visibleBuckets.newlyFollowed.length,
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
                key={`${activeCategory}-${search}-${sortOrder}-${dateFilter}-${hideReviewed}-${showKept}-${hideDeleted}-${multiTargetId ?? ""}-${multiBaselineId ?? ""}`}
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
