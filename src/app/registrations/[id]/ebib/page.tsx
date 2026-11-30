import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import QRCode from "qrcode";
import { getMessages } from "@/i18n";
import { fmtDateTime } from "@/lib/format";
import { signQr } from "@/lib/qr";
import { distanceOf, eventOf } from "@/services/race-registration";
import { ensureVirtualBib, getRegistration } from "@/services/registrations";
import { currentRunner } from "@/services/sessions";

export const dynamic = "force-dynamic";

// e-BIB: หน้าโชว์ที่จุดรับของ — BIB ใหญ่ + QR (เซ็นด้วย HMAC)
export default async function EbibPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const runner = await currentRunner();
  if (!runner) redirect("/login");
  const found = await getRegistration(Number(id));
  if (!found || found.runnerId !== runner.id) notFound();
  const reg = await ensureVirtualBib(await eventOf(found), found);
  const m = getMessages();
  if (reg.status !== "confirmed" || !reg.bibNumber) {
    return (
      <main className="mx-auto max-w-md px-4 py-10 text-center text-smoke">
        {m.ebib.notConfirmed}
        <div className="mt-4">
          <Link href={`/registrations/${reg.id}`} className="font-medium text-track underline">
            {m.reg.viewStatus}
          </Link>
        </div>
      </main>
    );
  }
  const [event, distance] = await Promise.all([eventOf(reg), distanceOf(reg)]);
  const isVirtual = event.type === "virtual";
  const distanceLabel = isVirtual ? (event.virtualTargetM ? `${(event.virtualTargetM / 1000).toLocaleString("th-TH")}K VIRTUAL` : "VIRTUAL") : distance?.label;
  const qrSvg = await QRCode.toString(signQr(reg.id), { type: "svg", margin: 1, width: 220, color: { dark: "#0f1f1c", light: "#ffffff" } });

  return (
    <main className="mx-auto max-w-sm px-4 py-8">
      <p className="mb-3 text-center text-xs text-smoke">{isVirtual ? m.ebib.virtualHint : m.ebib.hint}</p>
      <div className="bib-card px-6 pt-8 pb-6 text-center">
        <span className="bib-hole" />
        <div className="flex items-center justify-between text-[11px] font-semibold tracking-wide text-smoke">
          <span>{event.title.toUpperCase().slice(0, 24)}</span>
          <span>{distanceLabel}</span>
        </div>
        <div className="font-display mt-2 text-7xl font-bold leading-none tabular-nums">{reg.bibNumber}</div>
        <div className="mt-3 border-t-2 border-ink pt-3">
          <div className="font-display text-2xl font-bold leading-tight">{runner.nickname}</div>
          <div className="text-sm text-smoke">
            {runner.fullName} · {runner.runnerId}
          </div>
        </div>
        {isVirtual ? null : <div className="mx-auto mt-4 w-[220px]" dangerouslySetInnerHTML={{ __html: qrSvg }} />}
        <div className={`mt-3 flex justify-center gap-2 text-xs font-semibold ${isVirtual ? "hidden" : ""}`}>
          <span className={`rounded px-2 py-0.5 ${reg.kitReceivedAt ? "bg-track text-primary-fg" : "bg-bone-2 text-smoke"}`}>{m.ebib.kitReceived}</span>
          <span className={`rounded px-2 py-0.5 ${reg.checkedInAt ? "bg-track text-primary-fg" : "bg-bone-2 text-smoke"}`}>{m.ebib.checkedIn}</span>
        </div>
        <div className="mt-3 text-xs text-smoke">
          {fmtDateTime(event.startsAt)}
          {reg.shirtSize && reg.shirtSize !== "none" ? ` · ${m.shirt.yourSize} ${reg.shirtSize}` : ""}
        </div>
      </div>
      <div className="mt-4 text-center">
        <Link href={`/registrations/${reg.id}`} className="text-sm text-smoke underline">
          {m.reg.viewStatus}
        </Link>
      </div>
    </main>
  );
}
