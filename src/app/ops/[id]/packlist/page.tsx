import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PrintButton } from "@/components/ops/print-button";
import { itemLabel, SUPPLY_KEYS } from "@/lib/ops-calc";
import { STATION_KINDS, type StationKind } from "@/lib/ops-stations";
import { checkinWindow } from "@/services/ops-checkin";
import { listDeliveries, planFor } from "@/services/ops-plan";
import { loadOpsPageView } from "../load";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "ใบจัดของ · ห้องควบคุมวันงาน" };

type Line = { key: string; name: string; unit: string; qty: number };
type Group = { id: number; code: string | null; name: string; kind: string; kmMark: number | null; items: Line[] };

const fmt = (v: number) => v.toLocaleString("th-TH");
const thDate = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString("th-TH", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

// ใบจัดของ A4: หน้าแรกยอดรวม (สั่งซื้อ) + ใบต่อจุดแบบเช็กลิสต์ · ?m=ice ใบน้ำแข็งแยกให้ผู้ขาย
// ข้อมูลจากใบส่งของถ้าสร้างแล้ว ไม่งั้นใช้ตัวเลขจากสูตรตรงๆ
export default async function OpsPacklistPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ m?: string }> }) {
  const { id } = await params;
  const ice = (await searchParams).m === "ice";
  const { event, teams } = await loadOpsPageView(id, "plan", "/packlist");
  if (!event.opsEnabledAt) redirect(`/ops/${event.id}`);
  const [del, plan] = await Promise.all([listDeliveries(event.id, teams), planFor(event, teams)]);

  let groups: Group[];
  const fromDeliveries = del.deliveries.length > 0;
  if (fromDeliveries) {
    groups = del.stations.map((s) => ({ ...s, items: del.deliveries.filter((d) => d.stationId === s.id).map((d) => ({ key: d.item, ...itemLabel(d.item), qty: d.qtyPlan })) }));
  } else {
    groups = plan.rows.map((r) => ({
      id: r.id,
      code: r.code,
      name: r.name,
      kind: r.kind,
      kmMark: r.kmMark,
      items: SUPPLY_KEYS.filter((k) => (r[k] ?? 0) > 0).map((k) => ({ key: k, ...itemLabel(k), qty: r[k] as number })),
    }));
  }
  groups = groups
    .map((g) => ({ ...g, items: g.items.filter((i) => (ice ? i.key === "ice_kg" : i.key !== "ice_kg")) }))
    .filter((g) => g.items.length);
  const totals = new Map<string, Line>();
  for (const g of groups)
    for (const i of g.items) {
      const t = totals.get(i.key);
      if (t) t.qty += i.qty;
      else totals.set(i.key, { ...i });
    }
  const date = checkinWindow(event).date;
  const stamp = `ข้อมูล ณ ${new Date().toLocaleString("th-TH", { timeZone: "Asia/Bangkok" })}`;
  const Head = ({ tag }: { tag: string }) => (
    <div className="flex items-start justify-between gap-3 border-b-2 border-ink pb-2">
      <div>
        <h1 className="text-xl font-bold leading-tight">{event.title}</h1>
        <p className="text-sm">
          {thDate(date)} · {event.locationName}
        </p>
      </div>
      <span className="shrink-0 rounded-md border-2 border-ink px-2 py-1 text-sm font-bold">{tag}</span>
    </div>
  );

  return (
    <div className="packlist">
      <style>{`@media print { @page { size: A4; margin: 12mm } .sheet { break-after: page; border: 0 !important; padding: 0 !important; box-shadow: none !important } .sheet:last-child { break-after: auto } }`}</style>
      <div className="mb-3 flex flex-wrap items-center gap-2 print:hidden">
        <Link href={`/ops/${event.id}/packlist`} aria-current={!ice ? "page" : undefined} className={`h-9 rounded-full px-3 py-1.5 text-sm font-semibold ${!ice ? "bg-navy text-[#f3f2ec]" : "border border-bone-2"}`}>
          ใบจัดของ
        </Link>
        <Link href={`/ops/${event.id}/packlist?m=ice`} aria-current={ice ? "page" : undefined} className={`h-9 rounded-full px-3 py-1.5 text-sm font-semibold ${ice ? "bg-navy text-[#f3f2ec]" : "border border-bone-2"}`}>
          ใบน้ำแข็ง
        </Link>
        <span className="flex-1" />
        <PrintButton />
      </div>
      {!fromDeliveries ? <p className="mb-3 rounded-xl bg-bib/30 px-3 py-2 text-sm print:hidden">ยังไม่ได้สร้างใบส่งของ ตัวเลขนี้มาจากสูตรตรงๆ กด &quot;สร้างใบส่งของ&quot; ในหน้าคำนวณเพื่อแก้รายการต่อจุดได้</p> : null}
      {!groups.length ? (
        <p className="text-sm text-smoke">ยังไม่มีรายการ{ice ? "น้ำแข็ง" : "ของ"} ปักจุดน้ำและวาดเส้นทางก่อน</p>
      ) : (
        <div className="space-y-4 print:space-y-0">
          <section className="sheet rounded-[var(--radius-card)] border border-bone-2 bg-white p-5 text-ink">
            <Head tag={ice ? "ใบน้ำแข็ง" : "ยอดรวมสั่งซื้อ"} />
            <table className="mt-3 w-full text-sm">
              <thead>
                <tr className="border-b border-ink text-left">
                  <th className="py-1.5">รายการ</th>
                  <th className="py-1.5 text-right">รวม</th>
                  <th className="py-1.5 pl-2">หน่วย</th>
                </tr>
              </thead>
              <tbody>
                {[...totals.values()].sort((a, b) => (SUPPLY_KEYS.indexOf(a.key as never) + 1 || 99) - (SUPPLY_KEYS.indexOf(b.key as never) + 1 || 99)).map((t) => (
                  <tr key={t.key} className="border-b border-bone-2">
                    <td className="py-1.5">{t.name}</td>
                    <td className="py-1.5 text-right font-semibold tabular-nums">{fmt(t.qty)}</td>
                    <td className="py-1.5 pl-2">{t.unit}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {ice ? (
              <table className="mt-4 w-full text-sm">
                <thead>
                  <tr className="border-b border-ink text-left">
                    <th className="py-1.5">จุดส่ง</th>
                    <th className="py-1.5">กม.</th>
                    <th className="py-1.5 text-right">น้ำแข็ง (กก.)</th>
                    <th className="py-1.5 pl-3">ลงชื่อรับ</th>
                  </tr>
                </thead>
                <tbody>
                  {groups.map((g) => (
                    <tr key={g.id} className="border-b border-bone-2">
                      <td className="py-2">
                        {g.code ? `${g.code} · ` : ""}
                        {g.name}
                      </td>
                      <td className="py-2">{g.kmMark ?? ""}</td>
                      <td className="py-2 text-right font-semibold tabular-nums">{fmt(g.items[0].qty)}</td>
                      <td className="py-2 pl-3">______________</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : null}
            <p className="mt-3 text-xs text-smoke">{stamp}</p>
          </section>
          {!ice
            ? groups.map((g) => {
                const k = STATION_KINDS[(g.kind as StationKind) in STATION_KINDS ? (g.kind as StationKind) : "other"];
                return (
                  <section key={g.id} className="sheet rounded-[var(--radius-card)] border border-bone-2 bg-white p-5 text-ink">
                    <Head tag={`${g.code ?? ""} ${k.label}`.trim()} />
                    <h2 className="mt-3 text-2xl font-bold">
                      {g.code ? `${g.code} · ` : ""}
                      {g.name}
                      {g.kmMark != null ? <span className="ml-2 text-lg font-medium">กม. {g.kmMark}</span> : null}
                    </h2>
                    <table className="mt-3 w-full text-base">
                      <thead>
                        <tr className="border-b border-ink text-left text-sm">
                          <th className="w-10 py-1.5">จัด</th>
                          <th className="w-10 py-1.5">ส่ง</th>
                          <th className="py-1.5">รายการ</th>
                          <th className="py-1.5 text-right">จำนวน</th>
                          <th className="py-1.5 pl-2">หน่วย</th>
                        </tr>
                      </thead>
                      <tbody>
                        {g.items.map((i) => (
                          <tr key={i.key} className="border-b border-bone-2">
                            <td className="py-2">☐</td>
                            <td className="py-2">☐</td>
                            <td className="py-2">{i.name}</td>
                            <td className="py-2 text-right font-semibold tabular-nums">{fmt(i.qty)}</td>
                            <td className="py-2 pl-2">{i.unit}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <div className="mt-8 grid grid-cols-2 gap-6 text-sm">
                      <p>ผู้จัด ____________________</p>
                      <p>ผู้รับที่จุด ____________________</p>
                    </div>
                  </section>
                );
              })
            : null}
        </div>
      )}
    </div>
  );
}
