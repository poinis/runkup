import Link from "next/link";
import { getMessages } from "@/i18n";
import { currentRunner } from "@/services/sessions";
import { unreadCount } from "@/services/social";
import { countPendingApprovals } from "@/services/admin";
import { countPendingSlips } from "@/services/registrations";
import { fileUrl } from "@/lib/uploads";
import type { ThemePref } from "@/lib/theme";
import { Logo } from "./logo";
import { ThemeToggle } from "./theme-toggle";

export async function Nav({ themePref }: { themePref: ThemePref }) {
  const m = getMessages();
  const runner = await currentRunner();
  const unread = runner ? await unreadCount(runner.id) : 0;
  const [pendApprovals, pendSlips] = runner?.isAdmin ? await Promise.all([countPendingApprovals(), countPendingSlips()]) : [0, 0];
  const adminPending = pendApprovals + pendSlips;
  // ไม่มีงานรออนุมัติแต่มีสลิปค้าง → พาไปแท็บสลิปเลย
  const adminHref = pendApprovals === 0 && pendSlips > 0 ? "/admin/slips" : "/admin/approvals";
  return (
    <header className="sticky top-0 z-10 border-b border-bone-2 bg-bone/90 backdrop-blur print:hidden">
      <nav className="mx-auto flex max-w-3xl items-center justify-between px-4 py-2.5">
        <Link href="/" aria-label="RunKup หน้าแรก">
          <Logo />
        </Link>
        <div className="flex items-center gap-1 text-sm font-medium">
          <Link href="/events" className="hidden rounded-full px-3 py-1.5 hover:bg-surface-2 md:block">
            {m.nav.events}
          </Link>
          <Link href="/runners" aria-label={m.social.searchRunners} title={m.social.searchRunners} className="rounded-full p-2 hover:bg-surface-2">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
          </Link>
          {runner ? (
            <Link href="/me/inbox" aria-label={m.social.inbox} title={m.social.inbox} className="relative rounded-full p-2 hover:bg-surface-2">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4l2-2zM10 20a2 2 0 0 0 4 0" />
              </svg>
              {unread > 0 ? (
                <span data-testid="inbox-badge" className="absolute -right-0.5 -top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-bib px-1 text-[10px] font-bold text-navy">
                  {unread > 99 ? "99+" : unread}
                </span>
              ) : null}
            </Link>
          ) : null}
          {runner?.isAdmin ? (
            <Link href={adminHref} className="rounded-full px-3 py-1.5 text-xs font-semibold text-bib-ink hover:bg-surface-2">
              Admin
              {adminPending > 0 ? (
                <span data-testid="admin-badge" className="ml-1 rounded-full bg-bib px-1.5 py-px text-[10px] font-bold text-navy">
                  {adminPending > 99 ? "99+" : adminPending}
                </span>
              ) : null}
            </Link>
          ) : null}
          <ThemeToggle initial={themePref} />
          {runner ? (
            <Link href="/me" className="ml-1 flex items-center gap-1.5 rounded-full border-2 border-bib py-0.5 pl-0.5 pr-3 font-semibold">
              {runner.avatarPath ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={fileUrl(runner.avatarPath)} alt="" className="h-7 w-7 rounded-full object-cover" />
              ) : (
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-bib font-display text-sm font-bold text-navy">
                  {runner.nickname.slice(0, 1)}
                </span>
              )}
              {runner.nickname}
            </Link>
          ) : (
            <Link href="/login" className="ml-1 rounded-full bg-track px-4 py-1.5 font-semibold text-primary-fg">
              {m.nav.login}
            </Link>
          )}
        </div>
      </nav>
    </header>
  );
}
