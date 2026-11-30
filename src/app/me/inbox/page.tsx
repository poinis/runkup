import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getMessages } from "@/i18n";
import { fmtDateTime } from "@/lib/format";
import { currentRunner } from "@/services/sessions";
import { listInbox, markInboxRead } from "@/services/social";

export const dynamic = "force-dynamic";
const m = getMessages();
export const metadata: Metadata = { title: m.social.inbox };

// กระดิ่งแจ้งเตือน (ข้อ 6): ติดตาม / ปรบมือ / ความเห็น — เปิดหน้าแล้วถือว่าอ่านทั้งหมด
export default async function InboxPage() {
  const runner = await currentRunner();
  if (!runner) redirect("/login?next=/me/inbox");
  const items = await listInbox(runner.id);
  await markInboxRead(runner.id);

  return (
    <main className="mx-auto max-w-2xl px-4 py-6">
      <h1 className="text-3xl font-bold leading-none">{m.social.inbox}</h1>
      {items.length === 0 ? (
        <p className="mt-6 rounded-[var(--radius-card)] border border-dashed border-ink/30 p-6 text-center text-sm text-smoke">{m.social.inboxEmpty}</p>
      ) : (
        <ul className="mt-4 divide-y divide-bone-2 rounded-[var(--radius-card)] border border-bone-2 bg-surface">
          {items.map((it) => {
            const href = it.activity ? `/activities/${it.activity.id}${it.type === "comment" ? "#comments" : ""}` : `/@${it.actor.handle}`;
            const verb = it.type === "follow" ? m.social.inboxFollow : it.type === "kudos" ? m.social.inboxKudos : m.social.inboxComment;
            return (
              <li key={it.id} className={it.readAt ? "" : "bg-lime-soft/40"}>
                <Link href={href} className="flex items-start gap-3 px-4 py-3">
                  <span className="relative shrink-0">
                    {it.actor.avatarUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={it.actor.avatarUrl} alt="" className="h-10 w-10 rounded-full object-cover" />
                    ) : (
                      <span className="flex h-10 w-10 items-center justify-center rounded-full bg-bib font-display font-bold text-navy">{it.actor.nickname.slice(0, 1)}</span>
                    )}
                    <span className={`absolute -bottom-0.5 -right-0.5 flex h-5 w-5 items-center justify-center rounded-full border-2 border-surface text-[10px] ${it.type === "follow" ? "bg-sky text-white" : it.type === "kudos" ? "bg-lime text-navy" : "bg-bib text-navy"}`} aria-hidden="true">
                      {it.type === "follow" ? "+" : it.type === "kudos" ? "👏" : "💬"}
                    </span>
                  </span>
                  <span className="min-w-0 flex-1 text-sm">
                    <span className="font-semibold">{it.actor.nickname}</span> {verb}
                    {it.activity ? <span className="font-semibold"> {it.activity.title}</span> : null}
                    {it.commentBody ? <span className="mt-0.5 block truncate text-ink-2">“{it.commentBody}”</span> : null}
                    <span className="mt-0.5 block text-xs text-smoke">{fmtDateTime(it.createdAt)}</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
