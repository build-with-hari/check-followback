import type { FollowAccount, TimestampMap } from "./compare-follow-lists";
import { normalizeUsername } from "./instagram-username";

const WHITELIST_KEY = "followback_checker_whitelist_v1";
const REVIEWED_KEY = "followback_checker_reviewed_v1";
const SNAPSHOT_KEY = "followback_checker_snapshot_v1";

export type SavedSnapshot = {
  version: 1;
  savedAt: number;
  followingUsernames: string[];
  followerUsernames: string[];
  followingTimestamps: Record<string, number | null>;
  followerTimestamps: Record<string, number | null>;
};

export type SnapshotDiffResult = {
  lostFollowers: FollowAccount[];
  newFollowers: FollowAccount[];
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

function writeJson(key: string, value: unknown): void {
  if (!canUseStorage()) return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore quota or private-mode errors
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

export function loadSnapshot(): SavedSnapshot | null {
  if (!canUseStorage()) return null;
  try {
    const raw = window.localStorage.getItem(SNAPSHOT_KEY);
    if (!raw) return null;
    return parseSnapshotJson(raw);
  } catch {
    return null;
  }
}

export function saveSnapshot(snapshot: SavedSnapshot): void {
  writeJson(SNAPSHOT_KEY, snapshot);
}

export function clearSnapshot(): void {
  if (!canUseStorage()) return;
  try {
    window.localStorage.removeItem(SNAPSHOT_KEY);
  } catch {
    // ignore
  }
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

export function parseSnapshotJson(text: string): SavedSnapshot | null {
  try {
    const parsed: unknown = JSON.parse(text);
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
      return null;
    }
    const o = parsed as Record<string, unknown>;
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

    return {
      version: 1,
      savedAt,
      followingUsernames,
      followerUsernames,
      followingTimestamps: sanitizeTimestampMap(o.followingTimestamps),
      followerTimestamps: sanitizeTimestampMap(o.followerTimestamps),
    };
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
  baseline: SavedSnapshot,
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
