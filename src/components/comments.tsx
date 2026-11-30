"use client";

import Link from "next/link";
import { useState } from "react";
import { getMessages } from "@/i18n";
import { clientApi } from "@/lib/client-api";
import { fmtDateTime } from "@/lib/format";

const m = getMessages();

export type CommentView = { id: number; body: string; createdAt: string; runner: { id: number; handle: string; nickname: string; avatarUrl: string | null } };

// ความเห็นใต้การซ้อม: รายการ + ช่องพิมพ์ (ลบได้ถ้าเป็นเจ้าของความเห็นหรือเจ้าของการซ้อม)
export function Comments({ activityId, initial, viewerId, isOwner }: { activityId: number; initial: CommentView[]; viewerId: number | null; isOwner: boolean }) {
  const [items, setItems] = useState(initial);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const text = body.trim();
    if (!text || busy) return;
    setBusy(true);
    setError(null);
    try {
      const r = await clientApi<{ comment: CommentView }>("POST", `/api/v1/activities/${activityId}/comments`, { body: text });
      setItems((xs) => [...xs, r.comment]);
      setBody("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "ส่งไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: number) {
    const prev = items;
    setItems((xs) => xs.filter((c) => c.id !== id));
    try {
      await clientApi("DELETE", `/api/v1/activities/${activityId}/comments`, { commentId: id });
    } catch {
      setItems(prev);
    }
  }

  return (
    <section className="mt-6" id="comments">
      <h2 className="text-lg font-bold">
        {m.social.comments} <span className="text-sm font-medium text-smoke tabular-nums">{items.length}</span>
      </h2>
      {items.length === 0 ? <p className="mt-2 text-sm text-smoke">{m.social.commentEmpty}</p> : null}
      <ul className="mt-2 space-y-3">
        {items.map((c) => (
          <li key={c.id} className="flex gap-2.5">
            <Link href={`/@${c.runner.handle}`} className="shrink-0" aria-label={c.runner.nickname}>
              {c.runner.avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={c.runner.avatarUrl} alt="" className="h-8 w-8 rounded-full object-cover" />
              ) : (
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-bib font-display text-sm font-bold text-navy">{c.runner.nickname.slice(0, 1)}</span>
              )}
            </Link>
            <div className="min-w-0 flex-1 rounded-2xl rounded-tl-md bg-surface px-3 py-2">
              <div className="flex items-baseline justify-between gap-2 text-xs">
                <Link href={`/@${c.runner.handle}`} className="inline-flex min-h-6 min-w-6 items-center font-semibold text-ink">
                  {c.runner.nickname}
                </Link>
                <span className="shrink-0 text-smoke">{fmtDateTime(c.createdAt)}</span>
              </div>
              <p className="mt-0.5 whitespace-pre-line text-[15px] leading-snug">{c.body}</p>
              {viewerId === c.runner.id || isOwner ? (
                <button type="button" onClick={() => remove(c.id)} className="-ml-1.5 mt-0.5 min-h-6 min-w-8 px-1.5 text-xs text-smoke underline">
                  {m.social.commentDelete}
                </button>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
      {viewerId ? (
        <form onSubmit={send} className="mt-3 flex items-end gap-2">
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void send(e);
              }
            }}
            rows={1}
            maxLength={500}
            placeholder={m.social.commentPlaceholder}
            aria-label={m.social.comments}
            className="min-h-10 flex-1 resize-none rounded-2xl border border-bone-2 bg-surface px-3 py-2 text-[15px]"
          />
          <button type="submit" disabled={busy || !body.trim()} className="h-10 shrink-0 rounded-full bg-lime px-4 text-sm font-semibold text-navy disabled:opacity-50">
            {m.social.commentSend}
          </button>
        </form>
      ) : (
        <Link href={`/login?next=/activities/${activityId}`} className="mt-3 inline-block text-sm font-semibold text-lime-ink underline">
          {m.social.loginToComment}
        </Link>
      )}
      {error ? <p role="alert" className="mt-1 text-xs text-danger">{error}</p> : null}
    </section>
  );
}
