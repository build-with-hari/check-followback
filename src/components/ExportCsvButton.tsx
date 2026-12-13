"use client";

import type { CsvRow } from "@/lib/csv";
import { downloadCsv } from "@/lib/csv";

type ExportCsvButtonProps = {
  rows: CsvRow[];
  filename?: string;
  label?: string;
  variant?: "primary" | "secondary";
  disabled?: boolean;
};

export function ExportCsvButton({
  rows,
  filename = "followback-checker-export.csv",
  label = "Export CSV",
  variant = "primary",
  disabled,
}: ExportCsvButtonProps) {
  const styles =
    variant === "primary"
      ? "bg-zinc-900 text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white"
      : "border border-zinc-300 bg-white text-zinc-800 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800";

  return (
    <button
      type="button"
      disabled={disabled || rows.length === 0}
      onClick={() => downloadCsv(filename, rows)}
      className={[
        "inline-flex items-center justify-center rounded-lg px-3.5 py-2 text-sm font-medium shadow-sm transition-colors disabled:cursor-not-allowed disabled:opacity-50",
        styles,
      ].join(" ")}
    >
      {label}
    </button>
  );
}
