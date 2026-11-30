import { redirect } from "next/navigation";
import { getMessages } from "@/i18n";
import { hasEmailIdentity } from "@/services/line-auth";
import { currentRunner } from "@/services/sessions";
import { DeleteForm } from "./delete-form";

export const dynamic = "force-dynamic";

export default async function DeleteAccountPage() {
  const runner = await currentRunner();
  if (!runner) redirect("/login");
  const m = getMessages();
  const hasEmail = await hasEmailIdentity(runner.id);
  return (
    <main className="mx-auto max-w-md px-4 py-8">
      <h1 className="mb-3 text-4xl font-bold leading-none">{m.account.deleteTitle}</h1>
      <p className="mb-6 rounded-lg border border-danger/30 bg-danger-soft/60 px-4 py-3 text-sm">{m.account.deleteWarn}</p>
      <DeleteForm hasEmail={hasEmail} />
    </main>
  );
}
