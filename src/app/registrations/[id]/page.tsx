import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import QRCode from "qrcode";
import { getMessages } from "@/i18n";
import { signQr } from "@/lib/qr";
import { fmtDateTime } from "@/lib/format";
import { roleOf } from "@/services/events";
import { distanceOf, eventOf } from "@/services/race-registration";
import { ensureVirtualBib, getRegistration } from "@/services/registrations";
import { currentRunner } from "@/services/sessions";
import { Countdown } from "./countdown";
import { CancelButton } from "./cancel-button";
import { SlipUpload } from "./slip-upload";
import { SubmissionForm } from "./submission-form";
import { inSubmissionWindow, listSubmissions, toSubmissionDto } from "@/services/virtual";
import { listSlips, toSlipDto } from "@/services/slips";

export const dynamic = "force-dynamic";

// หน้าสถานะการสมัคร: ยอด/บัญชี/นับถอยหลัง (ticket 11 เพิ่มแนบสลิป, 13 เพิ่ม e-BIB)
export default async function RegistrationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const runner = await currentRunner();
  if (!runner) redirect("/login");
  const found = await getRegistration(Number(id));
  if (!found) notFound();
  const event = await eventOf(found);
  const reg = await ensureVirtualBib(event, found);
  const role = await roleOf(event.id, runner.id);
  if (reg.runnerId !== runner.id && !role && !runner.isAdmin) notFound();
  const m = getMessages();
  const [distance, slips] = await Promise.all([distanceOf(reg), listSlips(reg.id)]);
  const baht = (n: number) => `${n.toLocaleString("th-TH")} ${m.race.baht}`;
  const tone: Record<string, string> = {
    confirmed: "bg-track-soft text-track-2",
    pending_payment: "bg-bib-soft text-ink",
    pending_review: "bg-bib-soft text-ink",
    cancelled: "bg-bone-2 text-smoke",
    expired: "bg-bone-2 text-smoke",
    rejected: "bg-danger-soft text-danger",
  };

  return (
    <main className="mx-auto max-w-md px-4 py-8">
      <p className="text-sm text-smoke">
        <Link href={`/e/${event.slug}`} className="underline">
          {event.title}
        </Link>
      </p>
      <h1 className="text-4xl font-bold leading-none">{m.reg.statusTitle}</h1>
      <div className="mt-3 flex items-center gap-2">
        <span className={`rounded px-2 py-0.5 text-sm font-semibold ${tone[reg.status] ?? "bg-bone-2"}`}>{m.events.regStatus[reg.status]}</span>
        {reg.bibNumber ? <span className="font-display text-xl font-bold">BIB {reg.bibNumber}</span> : null}
      </div>

      <dl className="mt-6 divide-y divide-bone-2 border-y border-bone-2 text-sm">
        <Row label={m.events.startsAt} value={fmtDateTime(event.startsAt)} />
        {distance ? <Row label={m.race.distances} value={`${distance.label} · ${distance.price === 0 ? m.race.free : baht(distance.price)}`} /> : null}
        {reg.shirtSize ? <Row label={m.shirt.title} value={reg.shirtSize === "none" ? m.shirt.noShirt : reg.shirtSize} /> : null}
        {reg.addonsSnapshot.map((a, i) => (
          <Row key={i} label={m.reg.addons} value={`${a.name} · ${baht(a.price)}`} />
        ))}
        <Row label={m.reg.total} value={<span className="font-display text-xl font-bold">{reg.totalAmount === 0 ? m.race.free : baht(reg.totalAmount)}</span>} />
      </dl>

      {reg.status === "pending_payment" && reg.expiresAt ? (
        <div className="mt-6 rounded-[var(--radius-card)] border-2 border-bib bg-bib-soft/50 p-5">
          <div className="text-sm font-medium">{m.reg.payTitle}</div>
          <Countdown until={reg.expiresAt.toISOString()} />
          <div className="mt-4 text-sm text-smoke">{m.reg.payTo}</div>
          <div className="font-display text-2xl font-bold">
            {event.bankName} {event.bankAccount}
          </div>
          <div className="text-sm">{event.bankAccountName}</div>
          <div className="mt-3 text-sm text-smoke">{m.reg.amount}</div>
          <div className="font-display text-3xl font-bold tabular-nums">{baht(reg.totalAmount)}</div>
          <SlipUpload registrationId={reg.id} />
        </div>
      ) : null}
      {reg.status === "pending_review" ? <p className="mt-6 rounded-lg bg-bib-soft px-4 py-3 text-sm">{m.reg.pendingReviewHint}</p> : null}
      {event.type === "virtual" && reg.status === "confirmed" && reg.bibNumber && reg.runnerId === runner.id ? (
        <Link href={`/registrations/${reg.id}/ebib`} className="mt-6 block rounded-lg bg-ink px-4 py-3 text-center font-semibold text-bone">
          {m.ebib.open} · {reg.bibNumber}
        </Link>
      ) : null}
      {event.type === "virtual" && reg.status === "confirmed" && reg.runnerId === runner.id
        ? await (async () => {
            const subs = (await listSubmissions(reg.id)).map(toSubmissionDto);
            const approvedM = subs.filter((s) => s.status === "approved").reduce((a, s) => a + s.distanceM, 0);
            return (
              <SubmissionForm
                registrationId={reg.id}
                submissions={subs}
                cumulative={event.virtualCumulative}
                targetM={event.virtualTargetM ?? 0}
                windowOpen={inSubmissionWindow(event)}
                endsAt={event.endsAt ? event.endsAt.toISOString() : null}
                approvedM={approvedM}
              />
            );
          })()
        : null}
      {reg.status === "confirmed" && event.type !== "virtual" ? (
        <div className="mt-6 rounded-[var(--radius-card)] border-2 border-track bg-track-soft p-4">
          <p className="text-sm font-medium text-track-2">{m.reg.confirmedHint}</p>
          {reg.bibNumber && reg.runnerId === runner.id ? (
            <div className="mt-3 rounded-lg bg-white p-4 text-center">
              <p className="text-sm font-semibold text-ink">{m.ebib.kitQr}</p>
              <div
                className="mx-auto mt-2 w-[200px]"
                dangerouslySetInnerHTML={{
                  __html: await QRCode.toString(signQr(reg.id), { type: "svg", margin: 1, width: 200, color: { dark: "#0f1f1c", light: "#ffffff" } }),
                }}
              />
              <p className="mt-2 font-display text-2xl font-bold tabular-nums text-ink">{reg.bibNumber}</p>
              <p className={`mt-1 text-xs font-semibold ${reg.kitReceivedAt ? "text-track-2" : "text-smoke"}`}>
                {reg.kitReceivedAt ? `${m.ebib.kitReceived} · ${fmtDateTime(reg.kitReceivedAt)}` : m.ebib.kitQrHint}
              </p>
            </div>
          ) : null}
          {reg.bibNumber ? (
            <Link href={`/registrations/${reg.id}/ebib`} className="mt-3 block rounded-lg bg-ink px-4 py-3 text-center font-semibold text-bone">
              {m.ebib.open} · {reg.bibNumber}
            </Link>
          ) : null}
        </div>
      ) : null}
      {reg.status === "expired" ? <p className="mt-6 rounded-lg bg-bone-2 px-4 py-3 text-sm text-smoke">{m.reg.expiredHint}</p> : null}
      {reg.status === "rejected" ? (
        <div className="mt-6 rounded-[var(--radius-card)] border-2 border-danger/40 bg-danger-soft/40 p-5">
          <p className="text-sm text-danger">
            {m.reg.rejectedHint} {reg.reviewNote}
          </p>
          <SlipUpload registrationId={reg.id} reupload />
        </div>
      ) : null}
      {slips.length ? (
        <div className="mt-6">
          <div className="mb-2 text-sm font-medium text-ink-2">{m.reg.slipHistory}</div>
          <div className="flex gap-2 overflow-x-auto">
            {slips.map(toSlipDto).map((sl) => (
              // eslint-disable-next-line @next/next/no-img-element
              <a key={sl.id} href={sl.url} target="_blank" rel="noreferrer" className="relative shrink-0">
                <img src={sl.url} alt="slip" className="h-20 w-20 rounded-lg border border-bone-2 object-cover" />
                <span className={`absolute bottom-1 left-1 rounded px-1 text-[10px] font-semibold ${sl.status === "accepted" ? "bg-track text-primary-fg" : sl.status === "rejected" ? "bg-danger text-primary-fg" : "bg-bib text-ink"}`}>
                  {sl.status === "accepted" ? "✓" : sl.status === "rejected" ? "✕" : "…"}
                </span>
              </a>
            ))}
          </div>
        </div>
      ) : null}

      {reg.runnerId === runner.id && ["pending_payment", "pending_review", "confirmed"].includes(reg.status) && !reg.checkedInAt && event.startsAt > new Date() ? (
        <CancelButton registrationId={reg.id} />
      ) : null}
    </main>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[7rem_1fr] gap-3 py-2.5">
      <dt className="text-smoke">{label}</dt>
      <dd className="font-medium">{value}</dd>
    </div>
  );
}
