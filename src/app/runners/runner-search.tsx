"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { FollowButton } from "@/components/social-buttons";
import { getMessages } from "@/i18n";
import { clientApi } from "@/lib/client-api";

const m = getMessages();

type Found = { id: number; handle: string; nickname: string; runnerId: string; avatarUrl: string | null; province: string; isFollowing: boolean; isSelf: boolean };

export function RunnerSearch({ initialQuery, loggedIn }: { initialQuery: string; loggedIn: boolean }) {
  const [q, setQ] = useState(initialQuery);
  const [results, setResults] = useState<Found[] | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const term = q.trim();
    if (!term) {
      setResults(null);
      return;
    }
    const t = setTimeout(async () => {
      setBusy(true);
      try {
        const r = await clientApi<{ runners: Found[] }>("GET", `/api/v1/runners/search?q=${encodeURIComponent(term)}`);
        setResults(r.runners);
      } catch {
        setResults([]);
      } finally {
        setBusy(false);
      }
    }, 250);
    return () => clearTimeout(t);
  }, [q]);

  return (
    <div className="mt-4">
      <div className="relative">
        <svg className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-smoke" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={m.social.searchPlaceholder}
          aria-label={m.social.searchRunners}
          autoFocus
          className="h-12 w-full rounded-full border border-bone-2 bg-surface pl-11 pr-4 text-[15px]"
        />
      </div>
      {results === null ? null : results.length === 0 ? (
        <p className="mt-6 text-center text-sm text-smoke">{busy ? "…" : m.social.searchEmpty}</p>
      ) : (
        <ul className="mt-4 divide-y divide-bone-2 rounded-[var(--radius-card)] border border-bone-2 bg-surface">
          {results.map((r) => (
            <li key={r.id} className="flex items-center gap-3 px-4 py-3">
              <Link href={`/@${r.handle}`} className="shrink-0" aria-label={r.nickname}>
                {r.avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={r.avatarUrl} alt="" className="h-11 w-11 rounded-full object-cover" />
                ) : (
                  <span className="flex h-11 w-11 items-center justify-center rounded-full bg-bib font-display text-lg font-bold text-navy">{r.nickname.slice(0, 1)}</span>
                )}
              </Link>
              <div className="min-w-0 flex-1">
                <Link href={`/@${r.handle}`} className="block truncate font-semibold">
                  {r.nickname}
                </Link>
                <div className="truncate text-xs text-smoke">
                  @{r.handle} · {r.runnerId}
                  {r.province ? ` · ${r.province}` : ""}
                </div>
              </div>
              {r.isSelf ? null : <FollowButton handle={r.handle} initial={r.isFollowing} loggedIn={loggedIn} size="sm" />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
