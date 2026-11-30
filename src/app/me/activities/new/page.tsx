import { redirect } from "next/navigation";
import { ActivityForm } from "@/components/activity-form";
import { getMessages } from "@/i18n";
import { currentRunner } from "@/services/sessions";

export const dynamic = "force-dynamic";

export default async function NewActivityPage({ searchParams }: { searchParams: Promise<{ shared?: string }> }) {
  const { shared } = await searchParams;
  const runner = await currentRunner();
  if (!runner) redirect(`/login?next=${encodeURIComponent(shared ? `/me/activities/new?shared=${shared}` : "/me/activities/new")}`);
  const m = getMessages();
  return (
    <main className="mx-auto max-w-md px-4 py-6">
      <h1 className="mb-5 text-4xl font-bold leading-none">{m.activities.add}</h1>
      <ActivityForm shared={shared === "1" ? "file" : shared === "missing" ? "missing" : undefined} />
    </main>
  );
}
