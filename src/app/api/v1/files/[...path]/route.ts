import { and, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { ApiError, handler } from "@/lib/api";
import { readUpload } from "@/lib/uploads";
import { getRunnerById } from "@/services/runners";
import { runnerFromToken, tokenFromRequest } from "@/services/sessions";
import { getRegistration } from "@/services/registrations";
import { roleOf } from "@/services/events";
import { canSeeSlip } from "@/services/slips";
import { opsAccessOf } from "@/services/ops";
import { canSeeBankQr, ownsSlip } from "@/services/ops-volunteer";
import { viewerLinkFromRequest } from "@/services/ops-share";
import { isLandmarkPhoto } from "@/services/ops-landmarks";
import { isTeamMemberOf } from "@/services/ops-teams";

export const dynamic = "force-dynamic";

// GET /api/v1/files/<rel> — เสิร์ฟไฟล์อัปโหลดพร้อมตรวจสิทธิ์ตามชนิด
// records/<id>/... : เจ้าของเสมอ; คนอื่นเมื่อโปรไฟล์ไม่ซ่อน (ticket 11 เพิ่ม slips/... สำหรับ organizer)
export const GET = handler(async (req, ctx: { params: Promise<{ path: string[] }> }) => {
  const { path } = await ctx.params;
  const rel = path.join("/");
  const viewer = await runnerFromToken(await tokenFromRequest(req));
  const notFound = () => new ApiError(404, "not_found", "ไม่พบไฟล์");

  const [kind, idStr] = path;
  if (kind === "records") {
    const rows = await db.select().from(schema.runningRecords).where(eq(schema.runningRecords.id, Number(idStr))).limit(1);
    const rec = rows[0];
    if (!rec || !rec.photoPaths.includes(`/api/v1/files/${rel}`)) throw notFound();
    if (viewer?.id !== rec.runnerId) {
      const owner = await getRunnerById(rec.runnerId);
      if (!owner || owner.profileHidden) throw notFound();
    }
  } else if (kind === "activities") {
    // activities/<runnerId>/<file>: เจ้าของเสมอ; คนอื่นเมื่อรูปอยู่ในการซ้อมที่ public และเจ้าของไม่ซ่อนโปรไฟล์
    const ownerId = Number(idStr);
    const rows = await db
      .select({ visibility: schema.activities.visibility })
      .from(schema.activities)
      .where(and(eq(schema.activities.runnerId, ownerId), sql`${schema.activities.photoPaths} @> ${JSON.stringify([rel])}::jsonb`))
      .limit(1);
    if (!rows[0]) throw notFound();
    if (viewer?.id !== ownerId) {
      const owner = await getRunnerById(ownerId);
      if (!owner || owner.profileHidden || rows[0].visibility !== "public") throw notFound();
    }
  } else if (kind === "avatars") {
    const owner = await getRunnerById(Number(idStr));
    if (!owner || owner.avatarPath !== rel) throw notFound();
  } else if (kind === "virtual") {
    const reg = await getRegistration(Number(idStr));
    if (!reg) throw notFound();
    const role = await roleOf(reg.eventId, viewer?.id);
    if (!canSeeSlip(reg, viewer, role)) throw notFound();
  } else if (kind === "slips") {
    // สลิป: เจ้าของการสมัคร หรือ organizer/staff ของงาน หรือ admin
    const reg = await getRegistration(Number(idStr));
    if (!reg) throw notFound();
    const role = await roleOf(reg.eventId, viewer?.id);
    if (!canSeeSlip(reg, viewer, role)) throw notFound();
  } else if (kind === "ops") {
    // ops/<eventId>/<file>: รูปเช็กอิน/แจ้งเหตุ/สลิปค่าตอบแทน — ผู้จัดและผู้ควบคุมวันงาน (สลิป: อาสาเจ้าของด้วย)
    const eid = Number(idStr);
    if (!(await opsAccessOf(eid, viewer)) && !(viewer && (await ownsSlip(viewer.id, rel))) && !(await viewerLinkFromRequest(req, eid))?.pages.includes("control")) throw notFound();
  } else if (kind === "opsteam") {
    // opsteam/<teamId>/<file>: สลิปค่าตอบแทนของทีมอาสา — ทีมงานของทีม หรืออาสาเจ้าของสลิป (ผู้จัดงานไม่เห็น)
    if (!(await isTeamMemberOf(Number(idStr), viewer?.id)) && !(viewer && (await ownsSlip(viewer.id, rel)))) throw notFound();
  } else if (kind === "landmarks") {
    // landmarks/<eventId>/<file>: รูปแลนด์มาร์ก สาธารณะ (ใช้ในหน้านำเสนอ/ลิงก์สาธารณะ)
    if (!(await isLandmarkPhoto(Number(idStr), rel))) throw notFound();
  } else if (kind === "bankqr") {
    // bankqr/<runnerId>/<file>: เจ้าของ หรือผู้จัดงานที่ยืนยันให้คนนี้เป็นอาสา
    if (!(await canSeeBankQr(viewer, Number(idStr), (eventId) => opsAccessOf(eventId, viewer)))) throw notFound();
  } else {
    throw notFound();
  }

  const file = await readUpload(rel);
  if (!file) throw notFound();
  return new Response(new Uint8Array(file.buf), {
    headers: { "content-type": file.type, "cache-control": kind === "avatars" || kind === "landmarks" ? "public, max-age=86400" : "private, max-age=3600", "content-length": String(file.buf.length) },
  });
});
