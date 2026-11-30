import { notFound, redirect } from "next/navigation";
import { RecordForm } from "@/components/record-form";
import { getMessages } from "@/i18n";
import { toRecordDto } from "@/services/records";
import { ownSelfRecord } from "@/services/self-records";
import { currentRunner } from "@/services/sessions";

export const dynamic = "force-dynamic";

export default async function EditRecordPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const runner = await currentRunner();
  if (!runner) redirect("/login");
  const rec = await ownSelfRecord(runner.id, Number(id)).catch(() => null);
  if (!rec) notFound();
  const m = getMessages();
  return (
    <main className="mx-auto max-w-md px-4 py-6">
      <h1 className="mb-5 text-4xl font-bold leading-none">{m.records.editTitle}</h1>
      <RecordForm record={toRecordDto(rec)} />
    </main>
  );
}
