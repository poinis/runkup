import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getMessages } from "@/i18n";
import { getEventByIdOrSlug, roleOf } from "@/services/events";
import { currentRunner } from "@/services/sessions";
import { listEventSubmissions } from "@/services/virtual";
import { SubmissionReviewList } from "./review-list";

export const dynamic = "force-dynamic";

// หน้าตรวจหลักฐาน Virtual Run ของผู้จัด
export default async function SubmissionsPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ status?: string }> }) {
  const { id } = await params;
  const { status } = await searchParams;
  const runner = await currentRunner();
  if (!runner) redirect("/login");
  const event = await getEventByIdOrSlug(id);
  if (!event) notFound();
  const role = await roleOf(event.id, runner.id);
  if (!role && !runner.isAdmin) notFound();
  const m = getMessages();
  const active = status ?? "pending";
  const subs = await listEventSubmissions(event.id, active === "all" ? undefined : active);
  return (
    <main className="mx-auto max-w-2xl px-4 py-6">
      <p className="text-sm text-smoke">
        <Link href={`/e/${event.slug}`} className="underline">
          {event.title}
        </Link>
      </p>
      <h1 className="mb-4 text-4xl font-bold leading-none">{m.virtual.reviewTitle}</h1>
      <div className="mb-4 flex gap-1">
        {["pending", "approved", "rejected", "all"].map((s) => (
          <Link key={s} href={`/events/${event.id}/submissions?status=${s}`} className={`rounded-full px-3 py-1.5 text-sm font-medium ${active === s ? "bg-ink text-bone" : "border border-ink/20"}`}>
            {s === "all" ? m.review.all : m.virtual.status[s]}
          </Link>
        ))}
      </div>
      <SubmissionReviewList rows={subs} />
    </main>
  );
}
