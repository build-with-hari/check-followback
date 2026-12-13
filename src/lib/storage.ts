import type { FollowAccount, TimestampMap } from "./compare-follow-lists";
import { formatShortDate, normalizeUsername } from "./instagram-username";

const WHITELIST_KEY = "followback_checker_whitelist_v1";
const REVIEWED_KEY = "followback_checker_reviewed_v1";
const LEGACY_SNAPSHOT_KEY = "followback_checker_snapshot_v1";
const SNAPSHOTS_KEY = "followback_checker_snapshots_v2";
const AUTO_SAVE_KEY = "followback_checker_autosave_v1";

const MAX_STORED_SNAPSHOTS = 25;

export type SavedSnapshot = {
  version: 1;
  id: string;
  label: string;
  savedAt: number;
  sourceName?: string;
  followingUsernames: string[];
  followerUsernames: string[];
  followingTimestamps: Record<string, number | null>;
  followerTimestamps: Record<string, number | null>;
};

export type SnapshotDiffResult = {
  lostFollowers: FollowAccount[];
  newFollowers: FollowAccount[];
  newlyFollowed: FollowAccount[];
  unfollowedByYou: FollowAccount[];
};

function canUseStorage(): boolean {
  return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
}

function readStringArray(key: string): string[] {
  if (!canUseStorage()) return [];
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is string => typeof item === "string")
      .map((u) => normalizeUsername(u))
      .filter((u): u is string => u !== null);
  } catch {
    return [];
  }
}

function writeJson(key: string, value: unknown): boolean {
  if (!canUseStorage()) return false;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function loadAutoSavePreference(): boolean {
  if (!canUseStorage()) return true;
  try {
    const raw = window.localStorage.getItem(AUTO_SAVE_KEY);
    if (raw === null) return true;
    return raw === "true";
  } catch {
    return true;
  }
}

export function saveAutoSavePreference(enabled: boolean): void {
  if (!canUseStorage()) return;
  try {
    window.localStorage.setItem(AUTO_SAVE_KEY, enabled ? "true" : "false");
  } catch {
    // ignore
  }
}

export function loadWhitelist(): string[] {
  return [...new Set(readStringArray(WHITELIST_KEY))];
}

export function saveWhitelist(usernames: string[]): void {
  writeJson(WHITELIST_KEY, [...new Set(usernames)]);
}

export function loadReviewed(): string[] {
  return [...new Set(readStringArray(REVIEWED_KEY))];
}

export function saveReviewed(usernames: string[]): void {
  writeJson(REVIEWED_KEY, [...new Set(usernames)]);
}

function sanitizeTimestampMap(raw: unknown): Record<string, number | null> {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return {};
  const result: Record<string, number | null> = {};
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    const norm = normalizeUsername(key);
    if (!norm) continue;
    result[norm] =
      typeof val === "number" && Number.isFinite(val) && val > 0 ? val : null;
  }
  return result;
}

function parseSingleSnapshotObject(
  raw: unknown,
  fallbackIndex = 0,
): SavedSnapshot | null {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    return null;
  }
  const o = raw as Record<string, unknown>;
  if (!Array.isArray(o.followingUsernames) || !Array.isArray(o.followerUsernames)) {
    return null;
  }

  const followingUsernames = [
    ...new Set(
      o.followingUsernames
        .filter((u): u is string => typeof u === "string")
        .map((u) => normalizeUsername(u))
        .filter((u): u is string => u !== null),
    ),
  ];
  const followerUsernames = [
    ...new Set(
      o.followerUsernames
        .filter((u): u is string => typeof u === "string")
        .map((u) => normalizeUsername(u))
        .filter((u): u is string => u !== null),
    ),
  ];

  const savedAt =
    typeof o.savedAt === "number" && Number.isFinite(o.savedAt)
      ? o.savedAt
      : Date.now();
  const id =
    typeof o.id === "string" && o.id.trim().length > 0
      ? o.id.trim()
      : `snap_${savedAt}_${fallbackIndex}`;
  const sourceName =
    typeof o.sourceName === "string" && o.sourceName.trim().length > 0
      ? o.sourceName.trim()
      : undefined;
  const label =
    typeof o.label === "string" && o.label.trim().length > 0
      ? o.label.trim()
      : formatShortDate(savedAt) || "Saved snapshot";

  return {
    version: 1,
    id,
    label,
    savedAt,
    sourceName,
    followingUsernames,
    followerUsernames,
    followingTimestamps: sanitizeTimestampMap(o.followingTimestamps),
    followerTimestamps: sanitizeTimestampMap(o.followerTimestamps),
  };
}

/** Loads all saved snapshots sorted chronologically (oldest → newest). */
export function loadSnapshots(): SavedSnapshot[] {
  if (!canUseStorage()) return [];
  try {
    const rawV2 = window.localStorage.getItem(SNAPSHOTS_KEY);
    if (rawV2) {
      const parsed = parseSnapshotsBackupJson(rawV2);
      if (parsed) return sortSnapshotsChronologically(parsed);
    }

    // One-time migration from v1 single snapshot if present
    const rawV1 = window.localStorage.getItem(LEGACY_SNAPSHOT_KEY);
    if (rawV1) {
      const parsedV1 = parseSnapshotsBackupJson(rawV1);
      if (parsedV1 && parsedV1.length > 0) {
        saveSnapshots(parsedV1);
        window.localStorage.removeItem(LEGACY_SNAPSHOT_KEY);
        return sortSnapshotsChronologically(parsedV1);
      }
    }
    return [];
  } catch {
    return [];
  }
}

export function sortSnapshotsChronologically(
  snapshots: SavedSnapshot[],
): SavedSnapshot[] {
  return [...snapshots].sort((a, b) => a.savedAt - b.savedAt);
}

/**
 * Persists snapshots to localStorage. If browser storage quota is exceeded,
 * trims the oldest snapshots until it fits.
 */
export function saveSnapshots(snapshots: SavedSnapshot[]): {
  ok: boolean;
  stored: SavedSnapshot[];
  trimmed: boolean;
} {
  let list = sortSnapshotsChronologically(snapshots).slice(-MAX_STORED_SNAPSHOTS);
  let trimmed = list.length < snapshots.length;

  while (list.length > 0) {
    if (writeJson(SNAPSHOTS_KEY, list)) {
      return { ok: true, stored: list, trimmed };
    }
    list = list.slice(1);
    trimmed = true;
  }

  writeJson(SNAPSHOTS_KEY, []);
  return { ok: false, stored: [], trimmed };
}

export function clearAllSnapshots(): void {
  if (!canUseStorage()) return;
  try {
    window.localStorage.removeItem(SNAPSHOTS_KEY);
    window.localStorage.removeItem(LEGACY_SNAPSHOT_KEY);
  } catch {
    // ignore
  }
}

export function createSnapshot(params: {
  followingUsernames: string[];
  followerUsernames: string[];
  followingTimestamps: Record<string, number | null>;
  followerTimestamps: Record<string, number | null>;
  savedAt?: number;
  sourceName?: string;
  label?: string;
}): SavedSnapshot {
  const savedAt = params.savedAt ?? Date.now();
  const shortDate = formatShortDate(savedAt) || "Snapshot";
  const label =
    params.label ??
    (params.sourceName ? `${shortDate} · ${params.sourceName}` : shortDate);

  return {
    version: 1,
    id: `snap_${savedAt}_${Math.random().toString(36).slice(2, 8)}`,
    label,
    savedAt,
    sourceName: params.sourceName,
    followingUsernames: [...params.followingUsernames],
    followerUsernames: [...params.followerUsernames],
    followingTimestamps: { ...params.followingTimestamps },
    followerTimestamps: { ...params.followerTimestamps },
  };
}

export function areSnapshotsIdentical(
  a: Pick<SavedSnapshot, "followingUsernames" | "followerUsernames">,
  b: Pick<SavedSnapshot, "followingUsernames" | "followerUsernames">,
): boolean {
  if (
    a.followingUsernames.length !== b.followingUsernames.length ||
    a.followerUsernames.length !== b.followerUsernames.length
  ) {
    return false;
  }

  const aFollowing = new Set(a.followingUsernames);
  for (const u of b.followingUsernames) {
    if (!aFollowing.has(u)) return false;
  }

  const aFollowers = new Set(a.followerUsernames);
  for (const u of b.followerUsernames) {
    if (!aFollowers.has(u)) return false;
  }

  return true;
}

/** Parses either a single snapshot JSON or a multi-snapshot history backup JSON. */
export function parseSnapshotsBackupJson(text: string): SavedSnapshot[] | null {
  try {
    const parsed: unknown = JSON.parse(text);
    if (Array.isArray(parsed)) {
      const snaps = parsed
        .map((item, idx) => parseSingleSnapshotObject(item, idx))
        .filter((s): s is SavedSnapshot => s !== null);
      return snaps.length > 0 ? sortSnapshotsChronologically(snaps) : null;
    }

    if (parsed !== null && typeof parsed === "object") {
      const o = parsed as Record<string, unknown>;
      if (Array.isArray(o.snapshots)) {
        const snaps = o.snapshots
          .map((item, idx) => parseSingleSnapshotObject(item, idx))
          .filter((s): s is SavedSnapshot => s !== null);
        return snaps.length > 0 ? sortSnapshotsChronologically(snaps) : null;
      }

      const single = parseSingleSnapshotObject(parsed, 0);
      return single ? [single] : null;
    }

    return null;
  } catch {
    return null;
  }
}

export function parseWhitelistJson(text: string): string[] | null {
  try {
    const parsed: unknown = JSON.parse(text);
    const list = Array.isArray(parsed)
      ? parsed
      : parsed !== null &&
          typeof parsed === "object" &&
          Array.isArray((parsed as Record<string, unknown>).whitelist)
        ? ((parsed as Record<string, unknown>).whitelist as unknown[])
        : null;

    if (!list) return null;

    return [
      ...new Set(
        list
          .filter((u): u is string => typeof u === "string")
          .map((u) => normalizeUsername(u))
          .filter((u): u is string => u !== null),
      ),
    ];
  } catch {
    return null;
  }
}

export function diffWithSnapshot(
  current: {
    followingUsernames: string[];
    followerUsernames: string[];
    followingTimestamps: TimestampMap;
    followerTimestamps: TimestampMap;
  },
  baseline: {
    followingUsernames: string[];
    followerUsernames: string[];
    followingTimestamps: TimestampMap;
    followerTimestamps: TimestampMap;
  },
): SnapshotDiffResult {
  const curFollowing = new Set(current.followingUsernames);
  const curFollowers = new Set(current.followerUsernames);
  const baseFollowing = new Set(baseline.followingUsernames);
  const baseFollowers = new Set(baseline.followerUsernames);

  const lostFollowers = [...baseFollowers]
    .filter((u) => !curFollowers.has(u))
    .sort((a, b) => a.localeCompare(b))
    .map((username) => ({
      username,
      youFollowedAt: curFollowing.has(username)
        ? (current.followingTimestamps[username] ?? null)
        : (baseline.followingTimestamps[username] ?? null),
      followedYouAt: baseline.followerTimestamps[username] ?? null,
    }));

  const newFollowers = [...curFollowers]
    .filter((u) => !baseFollowers.has(u))
    .sort((a, b) => a.localeCompare(b))
    .map((username) => ({
      username,
      youFollowedAt: curFollowing.has(username)
        ? (current.followingTimestamps[username] ?? null)
        : null,
      followedYouAt: current.followerTimestamps[username] ?? null,
    }));

  const newlyFollowed = [...curFollowing]
    .filter((u) => !baseFollowing.has(u))
    .sort((a, b) => a.localeCompare(b))
    .map((username) => ({
      username,
      youFollowedAt: current.followingTimestamps[username] ?? null,
      followedYouAt: curFollowers.has(username)
        ? (current.followerTimestamps[username] ?? null)
        : null,
    }));

  const unfollowedByYou = [...baseFollowing]
    .filter((u) => !curFollowing.has(u))
    .sort((a, b) => a.localeCompare(b))
    .map((username) => ({
      username,
      youFollowedAt: baseline.followingTimestamps[username] ?? null,
      followedYouAt: curFollowers.has(username)
        ? (current.followerTimestamps[username] ?? null)
        : (baseline.followerTimestamps[username] ?? null),
    }));

  return {
    lostFollowers,
    newFollowers,
    newlyFollowed,
    unfollowedByYou,
  };
}

export function downloadJsonFile(filename: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], {
    type: "application/json;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
