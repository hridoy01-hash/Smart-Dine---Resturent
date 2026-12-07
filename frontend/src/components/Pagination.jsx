// Page numbers + "items per page" picker.
// usePerPage remembers each list's choice in the browser.

import { useState } from "react";
import Icon from "./Icon.jsx";

export const PER_PAGE_OPTIONS = [5, 10, 20, 50];

export function usePerPage(key, initial = 10) {
  const storageKey = "perPage_" + key;
  const [perPage, setPerPage] = useState(() => {
    try {
      const saved = Number(localStorage.getItem(storageKey));
      return PER_PAGE_OPTIONS.includes(saved) ? saved : initial;
    } catch { return initial; }
  });
  function change(n) {
    setPerPage(n);
    try { localStorage.setItem(storageKey, String(n)); } catch { /* private mode */ }
  }
  return [perPage, change];
}

// [1, "…", 4, 5, 6, "…", 12]
function pageList(page, pages) {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
  const list = [1];
  const from = Math.max(2, page - 1);
  const to = Math.min(pages - 1, page + 1);
  if (from > 2) list.push("…");
  for (let p = from; p <= to; p++) list.push(p);
  if (to < pages - 1) list.push("…");
  list.push(pages);
  return list;
}

export default function Pagination({ page, pages, total, perPage, onPage, onPerPage, label = "items" }) {
  if (!total) return null;
  const first = (page - 1) * perPage + 1;
  const last = Math.min(total, page * perPage);

  return (
    <nav className="pager" aria-label="Pages">
      <div className="pager-info">
        Showing <strong>{first}–{last}</strong> of <strong>{total}</strong> {label}
      </div>

      <div className="pager-controls">
        <label className="pager-size">
          <span>Per page</span>
          <select value={perPage} onChange={(e) => onPerPage(Number(e.target.value))}>
            {PER_PAGE_OPTIONS.map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>

        {pages > 1 && (
          <div className="pager-pages">
            <button className="pg-btn" onClick={() => onPage(page - 1)} disabled={page <= 1} aria-label="Previous page">
              <Icon name="chevronLeft" size={16} />
            </button>
            {pageList(page, pages).map((p, i) =>
              p === "…" ? (
                <span key={"gap" + i} className="pg-gap">…</span>
              ) : (
                <button
                  key={p}
                  className={p === page ? "pg-btn active" : "pg-btn"}
                  onClick={() => onPage(p)}
                  aria-current={p === page ? "page" : undefined}
                >
                  {p}
                </button>
              )
            )}
            <button className="pg-btn" onClick={() => onPage(page + 1)} disabled={page >= pages} aria-label="Next page">
              <Icon name="chevronRight" size={16} />
            </button>
          </div>
        )}
      </div>
    </nav>
  );
}

// Makes any server answer look like one page: { items, total, page, pages, limit }.
// An older backend ignores ?page= and sends the whole list (an array), so we cut the page here.
export function toPage(res, page, limit, keep = () => true) {
  if (!Array.isArray(res)) return res;
  return { ...paginate(res.filter(keep), page, limit), limit };
}

// For lists that are already fully loaded in the browser (e.g. customers).
export function paginate(list, page, perPage) {
  const pages = Math.max(1, Math.ceil(list.length / perPage));
  const safePage = Math.min(page, pages);
  return { items: list.slice((safePage - 1) * perPage, safePage * perPage), page: safePage, pages, total: list.length };
}
