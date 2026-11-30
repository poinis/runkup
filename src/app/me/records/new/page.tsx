import { redirect } from "next/navigation";
import { RecordForm } from "@/components/record-form";
import { getMessages } from "@/i18n";
import { currentRunner } from "@/services/sessions";

export const dynamic = "force-dynamic";

export default async function NewRecordPage() {
  const runner = await currentRunner();
  if (!runner) redirect("/login");
  const m = getMessages();
  return (
    <main className="mx-auto max-w-md px-4 py-6">
      <h1 className="mb-5 text-4xl font-bold leading-none">{m.records.addTitle}</h1>
      <RecordForm />
    </main>
  );
}
