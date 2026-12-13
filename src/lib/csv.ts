import { formatFollowDateForCsv } from "./instagram-username";

export type CsvRow = {
  username: string;
  category: string;
  youFollowedAt?: number | null;
  followedYouAt?: number | null;
  eventAt?: number | null;
};

function escapeCsvCell(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

export function buildCsvContent(rows: CsvRow[]): string {
  const header = "username,category,you_followed_at,followed_you_at,event_date";
  const lines = rows.map((r) =>
    [
      escapeCsvCell(r.username),
      escapeCsvCell(r.category),
      escapeCsvCell(formatFollowDateForCsv(r.youFollowedAt)),
      escapeCsvCell(formatFollowDateForCsv(r.followedYouAt)),
      escapeCsvCell(formatFollowDateForCsv(r.eventAt)),
    ].join(","),
  );
  return [header, ...lines].join("\n");
}

export function downloadCsv(filename: string, rows: CsvRow[]): void {
  const content = buildCsvContent(rows);
  const blob = new Blob([content], {
    type: "text/csv;charset=utf-8;",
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
