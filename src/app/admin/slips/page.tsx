import { getMessages } from "@/i18n";
import { listPendingSlipsAll } from "@/services/registrations";
import { ReviewList } from "@/app/events/[id]/registrations/review-list";

export const dynamic = "force-dynamic";

// สลิปรอตรวจจากทุกงาน (RunKup Admin) — layout ตรวจสิทธิ์แอดมินแล้ว
export default async function AdminSlipsPage() {
  const m = getMessages();
  const rows = await listPendingSlipsAll();
  return (
    <main className="mx-auto max-w-2xl px-4 py-6">
      <h1 className="mb-1 text-4xl font-bold leading-none">{m.admin.slips}</h1>
      <p className="mb-5 text-sm text-smoke">{m.admin.slipsHint}</p>
      <ReviewList rows={rows} />
    </main>
  );
}
