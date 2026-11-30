import Link from "next/link";
import { redirect } from "next/navigation";
import { RecordList, StatsRow } from "@/components/record-list";
import { getMessages } from "@/i18n";
import { computeStats, listRecords, toRecordDto } from "@/services/records";
import { currentRunner } from "@/services/sessions";

export const dynamic = "force-dynamic";

// ประวัติของฉัน: สถิติ + รายการ + เพิ่มเอง
export default async function MyRecordsPage() {
  const runner = await currentRunner();
  if (!runner) redirect("/login");
  const m = getMessages();
  const records = await listRecords(runner.id);
  return (
    <main className="mx-auto max-w-2xl px-4 py-6">
      <div className="mb-5 flex items-end justify-between">
        <h1 className="text-4xl font-bold leading-none">{m.records.title}</h1>
        <Link href="/me/records/new" className="rounded-lg bg-track px-4 py-2 text-sm font-semibold text-primary-fg">
          + {m.records.add}
        </Link>
      </div>
      <StatsRow stats={computeStats(records)} />
      <div className="mt-6">
        <RecordList records={records.map(toRecordDto)} empty={m.records.empty} editable />
      </div>
    </main>
  );
}
