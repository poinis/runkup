import { handler } from "@/lib/api";
import { loadOps } from "@/lib/ops-api";
import { crewCsv } from "@/services/ops-crew";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

// GET — รายชื่อทีมงานภาคสนามเป็น CSV (เปิดใน Excel ได้ ภาษาไทยไม่เพี้ยน)
export const GET = handler(async (req, ctx: Ctx) => {
  const { id } = await ctx.params;
  const { event } = await loadOps(req, id, "view");
  return new Response(await crewCsv(event.id), {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="crew-${event.id}.csv"`, "cache-control": "no-store" },
  });
});
