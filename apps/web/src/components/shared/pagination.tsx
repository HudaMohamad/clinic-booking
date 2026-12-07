"use client";

import { cn } from "@/lib/cn";

export function Pagination({
  page,
  pages,
  onPage,
  previous,
  next,
}: {
  page: number;
  pages: number;
  onPage: (page: number) => void;
  previous: string;
  next: string;
}) {
  if (pages <= 1) return null;
  return (
    <div className="flex flex-wrap gap-1 text-caption">
      <button type="button" className="rounded-full border border-border px-3 py-1 disabled:opacity-40" disabled={page <= 0} onClick={() => onPage(page - 1)}>
        {previous}
      </button>
      {pageItems(page, pages).map((item, index) =>
        item === "gap" ? (
          <span key={`gap-${index}`} className="min-w-8 px-1 py-1 text-center text-muted">…</span>
        ) : (
          <button
            key={item}
            type="button"
            className={cn("min-w-8 rounded-full px-2 py-1", item === page ? "bg-brand text-white" : "border border-border")}
            aria-current={item === page ? "page" : undefined}
            onClick={() => onPage(item)}
          >
            {item + 1}
          </button>
        ),
      )}
      <button type="button" className="rounded-full border border-border px-3 py-1 disabled:opacity-40" disabled={page >= pages - 1} onClick={() => onPage(page + 1)}>
        {next}
      </button>
    </div>
  );
}

function pageItems(current: number, pages: number): (number | "gap")[] {
  if (pages <= 7) return Array.from({ length: pages }, (_, index) => index);
  const visible = new Set([0, pages - 1, current, current - 1, current + 1].filter((index) => index >= 0 && index < pages));
  const sorted = [...visible].sort((a, b) => a - b);
  const items: (number | "gap")[] = [];
  for (const index of sorted) {
    const last = items[items.length - 1];
    if (typeof last === "number" && index - last > 1) items.push("gap");
    items.push(index);
  }
  return items;
}
