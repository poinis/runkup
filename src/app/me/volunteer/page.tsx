import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { myBank, myVolunteering, volunteerStats } from "@/services/ops-volunteer";
import { currentRunner } from "@/services/sessions";
import { MyVolunteer } from "./my-volunteer";
import { DirectoryConsent } from "./directory-consent";
import { directoryConsent } from "@/services/ops-directory";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "งานอาสาของฉัน" };

export default async function MyVolunteerPage() {
  const runner = await currentRunner();
  if (!runner) redirect("/login?next=/me/volunteer");
  const [items, stats, bank, consent] = await Promise.all([myVolunteering(runner.id), volunteerStats(runner.id), myBank(runner.id), directoryConsent(runner.id)]);
  return (
    <main className="mx-auto max-w-2xl px-4 py-6">
      <h1 className="mb-4 text-3xl font-bold leading-none">งานอาสาของฉัน</h1>
      <MyVolunteer initial={JSON.parse(JSON.stringify({ items, stats, bank }))} />
      <div className="mt-5">
        <DirectoryConsent initial={JSON.parse(JSON.stringify(consent))} />
      </div>
    </main>
  );
}
