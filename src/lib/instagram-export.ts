import JSZip from "jszip";
import {
  extractRelationshipEntry,
  formatShortDate,
  normalizeTimestampSeconds,
  type RelationshipEntry,
} from "@/lib/instagram-username";

export type InstagramParseSuccess = {
  ok: true;
  followingUsernames: string[];
  followerUsernames: string[];
  followingTimestamps: Record<string, number | null>;
  followerTimestamps: Record<string, number | null>;
  pendingRequestUsernames: string[];
  pendingRequestTimestamps: Record<string, number | null>;
  recentlyUnfollowedUsernames: string[];
  recentlyUnfollowedTimestamps: Record<string, number | null>;
  /** Best-effort export date in milliseconds (filename date, latest timestamp, or file modified date). */
  exportDateMs?: number;
  /** Original filename or friendly label for this upload. */
  sourceName?: string;
};

export type InstagramParseFailure = {
  ok: false;
  message: string;
};

export type InstagramParseResult = InstagramParseSuccess | InstagramParseFailure;

export type ParsedZipEntry = {
  id: string;
  fileName: string;
  label: string;
  exportDateMs: number;
  data: InstagramParseSuccess;
};

export type MultiZipParseResult = {
  parsed: ParsedZipEntry[];
  errors: { fileName: string; message: string }[];
};

const IGNORED_RELATIONSHIP_BASENAMES = new Set(
  [
    "removed_suggestions.json",
    "blocked_profiles.json",
    "close_friends.json",
    "recent_follow_requests.json",
    "custom_lists.json",
  ].map((s) => s.toLowerCase()),
);

type FileKind =
  | "following"
  | "followers"
  | "pendingRequests"
  | "recentlyUnfollowed";

function normalizeZipPath(path: string): string {
  return path.replace(/\\/g, "/").replace(/^\/+/, "");
}

function basenameFromPath(path: string): string {
  const n = normalizeZipPath(path);
  const i = n.lastIndexOf("/");
  return i === -1 ? n : n.slice(i + 1);
}

function isIgnoredBasename(basename: string): boolean {
  return IGNORED_RELATIONSHIP_BASENAMES.has(basename.toLowerCase());
}

function isFollowingBasename(basename: string): boolean {
  const lower = basename.toLowerCase();
  return lower === "following.json" || /^following_.+\.json$/i.test(basename);
}

function isFollowersBasename(basename: string): boolean {
  return /^followers_.+\.json$/i.test(basename);
}

function isPendingRequestsBasename(basename: string): boolean {
  const lower = basename.toLowerCase();
  return (
    lower === "pending_follow_requests.json" ||
    /^pending_follow_requests_.+\.json$/i.test(basename)
  );
}

function isRecentlyUnfollowedBasename(basename: string): boolean {
  const lower = basename.toLowerCase();
  return (
    lower === "recently_unfollowed_profiles.json" ||
    lower === "recently_unfollowed_accounts.json" ||
    /^recently_unfollowed_.+\.json$/i.test(basename)
  );
}

function classifyByBasename(basename: string): FileKind | null {
  if (!basename.toLowerCase().endsWith(".json")) return null;
  if (isIgnoredBasename(basename)) return null;
  if (isFollowingBasename(basename)) return "following";
  if (isFollowersBasename(basename)) return "followers";
  if (isPendingRequestsBasename(basename)) return "pendingRequests";
  if (isRecentlyUnfollowedBasename(basename)) return "recentlyUnfollowed";
  return null;
}

type ParsedShard = {
  rawEntryCount: number;
  parsedCount: number;
  entries: RelationshipEntry[];
};

function extractItemsArray(data: unknown, candidateKeys: string[]): unknown[] {
  if (Array.isArray(data)) return data;
  if (data !== null && typeof data === "object") {
    const o = data as Record<string, unknown>;
    for (const key of candidateKeys) {
      if (Array.isArray(o[key])) return o[key] as unknown[];
    }
  }
  return [];
}

function parseShardFromItems(items: unknown[]): ParsedShard {
  const entries: RelationshipEntry[] = [];
  for (const item of items) {
    const entry = extractRelationshipEntry(item);
    if (entry) entries.push(entry);
  }
  return {
    rawEntryCount: items.length,
    parsedCount: entries.length,
    entries,
  };
}

function parseFollowersJsonText(text: string): ParsedShard {
  const data: unknown = JSON.parse(text);
  return parseShardFromItems(
    extractItemsArray(data, ["relationships_followers"]),
  );
}

function parseFollowingJsonText(text: string): ParsedShard {
  const data: unknown = JSON.parse(text);
  const items =
    data !== null && typeof data === "object" && !Array.isArray(data)
      ? extractItemsArray(data, ["relationships_following"])
      : [];
  return parseShardFromItems(items);
}

function parsePendingRequestsJsonText(text: string): ParsedShard {
  const data: unknown = JSON.parse(text);
  return parseShardFromItems(
    extractItemsArray(data, [
      "relationships_follow_requests_sent",
      "relationships_pending_follow_requests",
    ]),
  );
}

function parseRecentlyUnfollowedJsonText(text: string): ParsedShard {
  const data: unknown = JSON.parse(text);
  return parseShardFromItems(
    extractItemsArray(data, [
      "relationships_unfollowed_users",
      "relationships_unfollowed_profiles",
    ]),
  );
}

type ParseDiagnostics = {
  followerFilesFound: number;
  followingFilesFound: number;
  rawFollowerEntries: number;
  rawFollowingEntries: number;
  parsedFollowersPerFile: number;
  parsedFollowingPerFile: number;
  uniqueFollowers: number;
  uniqueFollowing: number;
};

function formatDiagnostics(d: ParseDiagnostics): string {
  return [
    `Follower files found: ${d.followerFilesFound} · Following files found: ${d.followingFilesFound}`,
    `Follower entries (raw): ${d.rawFollowerEntries} · Parsed followers (before dedupe): ${d.parsedFollowersPerFile} · Unique followers: ${d.uniqueFollowers}`,
    `Following entries (raw): ${d.rawFollowingEntries} · Parsed following (before dedupe): ${d.parsedFollowingPerFile} · Unique following: ${d.uniqueFollowing}`,
  ].join("\n");
}

function mergeUniqueEntries(entries: RelationshipEntry[]): {
  usernames: string[];
  timestamps: Record<string, number | null>;
} {
  const map = new Map<string, number | null>();

  for (const entry of entries) {
    const existing = map.get(entry.username);
    if (existing === undefined) {
      map.set(entry.username, entry.timestamp);
    } else if (entry.timestamp !== null) {
      map.set(
        entry.username,
        existing === null ? entry.timestamp : Math.max(existing, entry.timestamp),
      );
    }
  }

  return {
    usernames: [...map.keys()],
    timestamps: Object.fromEntries(map),
  };
}

function inferDateFromFilename(name: string): number | null {
  // Matches Instagram's default naming: instagram-user-2026-12-13-xyz.zip or 2026_12_13
  const match = name.match(/(20\d{2})[-_](\d{2})[-_](\d{2})/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(year, month - 1, day, 12, 0, 0);
  return Number.isNaN(date.getTime()) ? null : date.getTime();
}

function findLatestTimestampMs(
  ...maps: Record<string, number | null>[]
): number | null {
  let maxSec = 0;
  for (const map of maps) {
    for (const val of Object.values(map)) {
      const sec = normalizeTimestampSeconds(val);
      if (sec !== null && sec > maxSec) {
        maxSec = sec;
      }
    }
  }
  return maxSec > 0 ? maxSec * 1000 : null;
}

type CollectedTexts = {
  followingTexts: string[];
  followerTexts: string[];
  pendingRequestTexts: string[];
  recentlyUnfollowedTexts: string[];
  jsonEntryCount: number;
  matchedPathCount: number;
  latestEntryDateMs: number | null;
};

async function readZipEntries(zipBuffer: ArrayBuffer): Promise<CollectedTexts> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(zipBuffer);
  } catch {
    throw new Error("ZIP_READ_FAILED");
  }

  const followingTexts: string[] = [];
  const followerTexts: string[] = [];
  const pendingRequestTexts: string[] = [];
  const recentlyUnfollowedTexts: string[] = [];
  let jsonEntryCount = 0;
  let matchedPathCount = 0;
  let latestEntryDateMs: number | null = null;

  const names = Object.keys(zip.files);
  for (const name of names) {
    const entry = zip.files[name];
    if (!entry || entry.dir) continue;

    const normalized = normalizeZipPath(name);
    const base = basenameFromPath(normalized);

    if (!base.toLowerCase().endsWith(".json")) continue;
    jsonEntryCount += 1;

    const kind = classifyByBasename(base);
    if (!kind) continue;

    matchedPathCount += 1;

    if (entry.date instanceof Date && !Number.isNaN(entry.date.getTime())) {
      const ms = entry.date.getTime();
      // Ignore default epoch/DOS zero dates
      if (ms > Date.UTC(2010, 0, 1)) {
        latestEntryDateMs =
          latestEntryDateMs === null ? ms : Math.max(latestEntryDateMs, ms);
      }
    }

    const text = await entry.async("string");

    switch (kind) {
      case "following":
        followingTexts.push(text);
        break;
      case "followers":
        followerTexts.push(text);
        break;
      case "pendingRequests":
        pendingRequestTexts.push(text);
        break;
      case "recentlyUnfollowed":
        recentlyUnfollowedTexts.push(text);
        break;
    }
  }

  return {
    followingTexts,
    followerTexts,
    pendingRequestTexts,
    recentlyUnfollowedTexts,
    jsonEntryCount,
    matchedPathCount,
    latestEntryDateMs,
  };
}

async function collectFromZipFile(file: File): Promise<CollectedTexts> {
  const buffer = await file.arrayBuffer();
  return readZipEntries(buffer);
}

async function classifyLooseJsonFile(
  file: File,
  text: string,
): Promise<FileKind | null> {
  const base = basenameFromPath(file.name);
  if (!base.toLowerCase().endsWith(".json")) return null;
  if (isIgnoredBasename(base)) return null;

  const byName = classifyByBasename(base);
  if (byName) return byName;

  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }

  if (data !== null && typeof data === "object" && !Array.isArray(data)) {
    const o = data as Record<string, unknown>;
    if (Array.isArray(o.relationships_following)) return "following";
    if (Array.isArray(o.relationships_followers)) return "followers";
    if (
      Array.isArray(o.relationships_follow_requests_sent) ||
      Array.isArray(o.relationships_pending_follow_requests)
    ) {
      return "pendingRequests";
    }
    if (
      Array.isArray(o.relationships_unfollowed_users) ||
      Array.isArray(o.relationships_unfollowed_profiles)
    ) {
      return "recentlyUnfollowed";
    }
  }

  return null;
}

export async function parseInstagramExportFromFiles(
  files: File[],
): Promise<InstagramParseResult> {
  const followingTexts: string[] = [];
  const followerTexts: string[] = [];
  const pendingRequestTexts: string[] = [];
  const recentlyUnfollowedTexts: string[] = [];
  let zipHadJson = false;
  let zipMatchedAny = false;
  let latestZipEntryDateMs: number | null = null;
  let filenameDateMs: number | null = null;
  let primarySourceName: string | undefined;

  for (const file of files) {
    if (!primarySourceName) primarySourceName = file.name;
    const fromName = inferDateFromFilename(file.name);
    if (fromName !== null) {
      filenameDateMs =
        filenameDateMs === null ? fromName : Math.max(filenameDateMs, fromName);
    }

    const name = file.name.toLowerCase();
    if (name.endsWith(".zip")) {
      let collected: CollectedTexts;
      try {
        collected = await collectFromZipFile(file);
      } catch (e) {
        if (e instanceof Error && e.message === "ZIP_READ_FAILED") {
          return {
            ok: false,
            message:
              "Could not read that ZIP file. Make sure it is a valid Instagram data export archive.",
          };
        }
        throw e;
      }
      zipHadJson ||= collected.jsonEntryCount > 0;
      zipMatchedAny ||= collected.matchedPathCount > 0;
      if (collected.latestEntryDateMs !== null) {
        latestZipEntryDateMs =
          latestZipEntryDateMs === null
            ? collected.latestEntryDateMs
            : Math.max(latestZipEntryDateMs, collected.latestEntryDateMs);
      }
      followingTexts.push(...collected.followingTexts);
      followerTexts.push(...collected.followerTexts);
      pendingRequestTexts.push(...collected.pendingRequestTexts);
      recentlyUnfollowedTexts.push(...collected.recentlyUnfollowedTexts);
      continue;
    }

    if (name.endsWith(".json")) {
      const text = await file.text();
      const kind = await classifyLooseJsonFile(file, text);
      if (!kind) continue;
      if (kind === "following") followingTexts.push(text);
      else if (kind === "followers") followerTexts.push(text);
      else if (kind === "pendingRequests") pendingRequestTexts.push(text);
      else recentlyUnfollowedTexts.push(text);
    }
  }

  if (followingTexts.length === 0 && followerTexts.length === 0) {
    const hadZip = files.some((f) => f.name.toLowerCase().endsWith(".zip"));
    if (hadZip && zipHadJson && !zipMatchedAny) {
      return {
        ok: false,
        message:
          'No follower/following JSON was found under connections/followers_and_following. Request your Instagram export in JSON format and include "Following & Followers".',
      };
    }
    if (hadZip && !zipHadJson) {
      return {
        ok: false,
        message:
          "That ZIP does not contain JSON files. Use Instagram’s JSON export (not HTML only).",
      };
    }
    return {
      ok: false,
      message:
        "No recognized export files found. Add the ZIP from Instagram or select following.json / following_*.json and followers_*.json from connections/followers_and_following.",
    };
  }

  if (followingTexts.length === 0) {
    return {
      ok: false,
      message:
        "Could not find following.json or following_*.json. Check that your export includes Following & Followers.",
    };
  }

  if (followerTexts.length === 0) {
    return {
      ok: false,
      message:
        "Could not find followers_*.json files. Check that your export includes Followers.",
    };
  }

  const rawFollowingParsed: RelationshipEntry[] = [];
  const rawFollowerParsed: RelationshipEntry[] = [];
  const rawPendingParsed: RelationshipEntry[] = [];
  const rawUnfollowedParsed: RelationshipEntry[] = [];
  let rawFollowingEntries = 0;
  let rawFollowerEntries = 0;
  let parsedFollowingPerFile = 0;
  let parsedFollowersPerFile = 0;

  try {
    for (const t of followingTexts) {
      const shard = parseFollowingJsonText(t);
      rawFollowingEntries += shard.rawEntryCount;
      parsedFollowingPerFile += shard.parsedCount;
      rawFollowingParsed.push(...shard.entries);
    }
    for (const t of followerTexts) {
      const shard = parseFollowersJsonText(t);
      rawFollowerEntries += shard.rawEntryCount;
      parsedFollowersPerFile += shard.parsedCount;
      rawFollowerParsed.push(...shard.entries);
    }
  } catch (e) {
    if (e instanceof SyntaxError) {
      return {
        ok: false,
        message:
          "One of the JSON files could not be parsed. Make sure you are using the official Instagram JSON export.",
      };
    }
    throw e;
  }

  for (const t of pendingRequestTexts) {
    try {
      rawPendingParsed.push(...parsePendingRequestsJsonText(t).entries);
    } catch {
      // skip invalid optional shard
    }
  }

  for (const t of recentlyUnfollowedTexts) {
    try {
      rawUnfollowedParsed.push(...parseRecentlyUnfollowedJsonText(t).entries);
    } catch {
      // skip invalid optional shard
    }
  }

  const mergedFollowing = mergeUniqueEntries(rawFollowingParsed);
  const mergedFollowers = mergeUniqueEntries(rawFollowerParsed);
  const mergedPending = mergeUniqueEntries(rawPendingParsed);
  const mergedUnfollowed = mergeUniqueEntries(rawUnfollowedParsed);

  const diagnostics: ParseDiagnostics = {
    followerFilesFound: followerTexts.length,
    followingFilesFound: followingTexts.length,
    rawFollowerEntries,
    rawFollowingEntries,
    parsedFollowersPerFile,
    parsedFollowingPerFile,
    uniqueFollowers: mergedFollowers.usernames.length,
    uniqueFollowing: mergedFollowing.usernames.length,
  };
  const diagBlock = formatDiagnostics(diagnostics);

  if (mergedFollowing.usernames.length === 0) {
    return {
      ok: false,
      message:
        "Following files were found but no usernames could be read. Check that entries use title, value, or profile links Instagram expects.\n\n" +
        diagBlock,
    };
  }

  if (mergedFollowers.usernames.length === 0) {
    return {
      ok: false,
      message:
        "Follower files were found but no usernames could be read. Check that entries use value, title, or profile links Instagram expects.\n\n" +
        diagBlock,
    };
  }

  const fileModifiedMs = files.reduce(
    (max, f) => (f.lastModified > max ? f.lastModified : max),
    0,
  );
  const exportDateMs =
    filenameDateMs ??
    latestZipEntryDateMs ??
    findLatestTimestampMs(mergedFollowing.timestamps, mergedFollowers.timestamps) ??
    (fileModifiedMs > 0 ? fileModifiedMs : Date.now());

  return {
    ok: true,
    followingUsernames: mergedFollowing.usernames,
    followerUsernames: mergedFollowers.usernames,
    followingTimestamps: mergedFollowing.timestamps,
    followerTimestamps: mergedFollowers.timestamps,
    pendingRequestUsernames: mergedPending.usernames,
    pendingRequestTimestamps: mergedPending.timestamps,
    recentlyUnfollowedUsernames: mergedUnfollowed.usernames,
    recentlyUnfollowedTimestamps: mergedUnfollowed.timestamps,
    exportDateMs,
    sourceName: primarySourceName,
  };
}

/**
 * Parses multiple Instagram export ZIPs independently and sorts them
 * chronologically (oldest → newest) for multi-ZIP diff comparison.
 */
export async function parseMultipleZipExports(
  zipFiles: File[],
): Promise<MultiZipParseResult> {
  const parsed: ParsedZipEntry[] = [];
  const errors: { fileName: string; message: string }[] = [];

  for (let i = 0; i < zipFiles.length; i += 1) {
    const file = zipFiles[i];
    const result = await parseInstagramExportFromFiles([file]);
    if (!result.ok) {
      errors.push({ fileName: file.name, message: result.message });
      continue;
    }

    const exportDateMs = result.exportDateMs ?? (file.lastModified || Date.now());
    const shortDate = formatShortDate(exportDateMs);
    const label = shortDate ? `${shortDate} (${file.name})` : file.name;

    parsed.push({
      id: `zip_${exportDateMs}_${i}_${file.name}`,
      fileName: file.name,
      label,
      exportDateMs,
      data: result,
    });
  }

  parsed.sort((a, b) => {
    if (a.exportDateMs !== b.exportDateMs) return a.exportDateMs - b.exportDateMs;
    return a.fileName.localeCompare(b.fileName);
  });

  return { parsed, errors };
}
