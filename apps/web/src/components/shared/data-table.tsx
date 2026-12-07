"use client";

import { Pagination } from "@/components/shared/pagination";
import { Select } from "@/components/ui/ui";
import { cn } from "@/lib/cn";
import { useTranslations } from "next-intl";
import { useEffect, useState, type ReactNode } from "react";

export type Column<T> = {
  key: string;
  header: string;
  render: (row: T) => ReactNode;
  align?: "end";
  primary?: boolean;
};

export function DataTable<T extends { id: string }>({
  rows,
  columns,
  onRow,
  empty,
}: {
  rows: T[];
  columns: Column<T>[];
  onRow?: (row: T) => void;
  empty: ReactNode;
}) {
  const t = useTranslations("common");
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(25);
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    setCompact(localStorage.getItem("dcms.density") === "compact");
  }, []);
  const pageCount = Math.max(1, Math.ceil(rows.length / size));
  const safePage = Math.min(page, pageCount - 1);
  const slice = rows.slice(safePage * size, safePage * size + size);
  const from = rows.length === 0 ? 0 : safePage * size + 1;
  const to = Math.min(rows.length, safePage * size + size);
  return (
    <div className="overflow-hidden rounded-card border border-border bg-surface shadow-1">
      {rows.length === 0 ? (
        empty
      ) : (
        <>
          <div className="hidden sm:block overflow-x-auto">
            <table className="w-full border-collapse text-table">
              <thead className="sticky top-0 bg-bg">
                <tr className="h-11 border-b border-border">
                  {columns.map((column) => (
                    <th key={column.key} className={cn("px-4 text-start text-caption font-semibold text-text", column.align === "end" && "text-end")}>
                      {column.header}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {slice.map((row) => (
                  <tr key={row.id} className={cn("border-b border-border hover:bg-bg", onRow && "cursor-pointer", compact ? "h-11" : "h-[52px]")} onClick={() => onRow?.(row)}>
                    {columns.map((column) => (
                      <td key={column.key} className={cn("px-4 text-text", column.align === "end" && "text-end tabular")}>
                        {column.render(row)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="sm:hidden">
            {slice.map((row) => (
              <article key={row.id} className="border-b border-border p-4" onClick={() => onRow?.(row)}>
                <div className="mb-2 font-semibold">{columns.find((column) => column.primary)?.render(row) ?? columns[0].render(row)}</div>
                <dl className="space-y-1">
                  {columns.filter((column) => !column.primary).slice(0, 4).map((column) => (
                    <div key={column.key} className="flex justify-between gap-3 text-table">
                      <dt className="text-muted">{column.header}</dt>
                      <dd>{column.render(row)}</dd>
                    </div>
                  ))}
                </dl>
              </article>
            ))}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-table">
            <p>{t("showing", { from, to, total: rows.length })}</p>
            <div className="flex items-center gap-2">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={compact}
                  onChange={(event) => {
                    setCompact(event.target.checked);
                    localStorage.setItem("dcms.density", event.target.checked ? "compact" : "regular");
                  }}
                />
                {t("compact")}
              </label>
              <Select className="w-[5.5rem] shrink-0" aria-label={t("pageSize")} value={String(size)} onChange={(value) => { setSize(Number(value)); setPage(0); }} options={[25, 50, 100].map((value) => ({ value: String(value), label: String(value) }))} />
              <Pagination page={safePage} pages={pageCount} onPage={setPage} previous={t("previous")} next={t("next")} />
            </div>
          </div>
        </>
      )}
    </div>
  );
}
