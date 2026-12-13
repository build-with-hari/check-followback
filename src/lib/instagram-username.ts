/**
 * Instagram export relationship item → normalized username (lowercase) + follow timestamp.
 */

export type RelationshipEntry = {
  username: string;
  timestamp: number | null;
};

export function normalizeUsername(raw: string): string | null {
  let s = raw.trim();
  if (s.startsWith("@")) s = s.slice(1).trim();
  if (s.length === 0) return null;
  return s.toLowerCase();
}

export function usernameFromInstagramUrl(href: string): string | null {
  const trimmed = href.trim();
  if (!trimmed) return null;

  let pathPart: string;
  try {
    const u = new URL(trimmed);
    const host = u.hostname.toLowerCase().replace(/^www\./, "");
    if (!host.endsWith("instagram.com")) {
      return null;
    }
    pathPart = u.pathname;
  } catch {
    return null;
  }

  pathPart = pathPart.replace(/\/+$/, "");
  const segments = pathPart.split("/").filter(Boolean);
  if (segments.length === 0) return null;

  let i = 0;
  if (segments[i]?.toLowerCase() === "_u") i += 1;
  if (i >= segments.length) return null;

  return normalizeUsername(segments[i] ?? "");
}

function parseValidTimestamp(raw: unknown): number | null {
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) {
    return Math.trunc(raw);
  }
  if (typeof raw === "string" && raw.trim().length > 0) {
    const parsed = Number(raw.trim());
    if (Number.isFinite(parsed) && parsed > 0) {
      return Math.trunc(parsed);
    }
  }
  return null;
}

export function extractTimestampFromRelationshipItem(item: unknown): number | null {
  if (item === null || typeof item !== "object") return null;
  const o = item as Record<string, unknown>;

  const sld = o.string_list_data;
  const first =
    Array.isArray(sld) && sld.length > 0 && sld[0] !== null && typeof sld[0] === "object"
      ? (sld[0] as Record<string, unknown>)
      : null;

  if (first) {
    const fromSld = parseValidTimestamp(first.timestamp);
    if (fromSld !== null) return fromSld;
  }

  return parseValidTimestamp(o.timestamp);
}

export function extractUsernameFromRelationshipItem(item: unknown): string | null {
  if (item === null || typeof item !== "object") return null;
  const o = item as Record<string, unknown>;

  const sld = o.string_list_data;
  const first =
    Array.isArray(sld) && sld.length > 0 && sld[0] !== null && typeof sld[0] === "object"
      ? (sld[0] as Record<string, unknown>)
      : null;

  const tryValue = (v: unknown): string | null => {
    if (typeof v !== "string") return null;
    return normalizeUsername(v);
  };

  if (first) {
    const fromSldValue = tryValue(first.value);
    if (fromSldValue) return fromSldValue;
  }

  const fromTitle = tryValue(o.title);
  if (fromTitle) return fromTitle;

  const fromTopValue = tryValue(o.value);
  if (fromTopValue) return fromTopValue;

  if (first && typeof first.href === "string") {
    const fromSldHref = usernameFromInstagramUrl(first.href);
    if (fromSldHref) return fromSldHref;
  }

  const fromItemHref = usernameFromInstagramUrl(typeof o.href === "string" ? o.href : "");
  if (fromItemHref) return fromItemHref;

  return null;
}

export function extractRelationshipEntry(item: unknown): RelationshipEntry | null {
  const username = extractUsernameFromRelationshipItem(item);
  if (!username) return null;

  return {
    username,
    timestamp: extractTimestampFromRelationshipItem(item),
  };
}

function timestampToDate(timestamp: number | null | undefined): Date | null {
  if (timestamp == null || !Number.isFinite(timestamp) || timestamp <= 0) {
    return null;
  }
  // Instagram uses Unix seconds; guard against millisecond timestamps if ever encountered.
  const ms = timestamp > 1e12 ? timestamp : timestamp * 1000;
  const date = new Date(ms);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Human-readable local date for UI display (e.g., "12 Mar 2026, 11:51 am"). */
export function formatFollowDate(
  timestamp: number | null | undefined,
  locale?: string,
): string {
  const date = timestampToDate(timestamp);
  if (!date) return "";

  return new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

/** Spreadsheet-friendly local date for CSV export (YYYY-MM-DD HH:mm:ss). */
export function formatFollowDateForCsv(timestamp: number | null | undefined): string {
  const date = timestampToDate(timestamp);
  if (!date) return "";

  const pad = (n: number) => String(n).padStart(2, "0");
  return [
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`,
    `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`,
  ].join(" ");
}
