import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { ApiError } from "@/lib/api";
import { deleteFile } from "@/lib/uploads";
import { verifyPassword } from "@/lib/crypto";
import type { RunnerRow } from "./runners";

const { runners, runnerPrivate, authIdentities, sessions, runningRecords, notifications } = schema;

// ลบบัญชี (PDPA): ข้อมูลส่วนตัวหาย ชื่อเป็น "Runner RK-xxxxxx" ล็อกอินไม่ได้; registrations/results/verified records คงอยู่แบบไม่ระบุตัวตน
export async function deleteAccount(runner: RunnerRow, auth: { password?: string; confirm?: boolean }): Promise<void> {
  const ids = await db.select().from(authIdentities).where(eq(authIdentities.runnerId, runner.id));
  const email = ids.find((i) => i.provider === "email");
  if (email?.passwordHash) {
    if (!auth.password || !(await verifyPassword(auth.password, email.passwordHash))) throw new ApiError(401, "invalid_credentials", "รหัสผ่านไม่ถูกต้อง");
  } else if (!auth.confirm) {
    throw new ApiError(400, "confirm_required", "ต้องยืนยันการลบบัญชี");
  }

  // รูป self-reported ลบไฟล์ด้วย
  const selfRecords = await db.select().from(runningRecords).where(and(eq(runningRecords.runnerId, runner.id), eq(runningRecords.source, "self_reported")));
  for (const r of selfRecords) await Promise.all(r.photoPaths.map((p) => deleteFile(p.replace(/^\/api\/v1\/files\//, ""))));

  if (runner.avatarPath) await deleteFile(runner.avatarPath);
  const anon = `Runner ${runner.runnerId}`;
  await db.transaction(async (tx) => {
    await tx.delete(runningRecords).where(and(eq(runningRecords.runnerId, runner.id), eq(runningRecords.source, "self_reported")));
    await tx.delete(runnerPrivate).where(eq(runnerPrivate.runnerId, runner.id));
    await tx.delete(authIdentities).where(eq(authIdentities.runnerId, runner.id));
    await tx.delete(sessions).where(eq(sessions.runnerId, runner.id));
    await tx.delete(notifications).where(eq(notifications.runnerId, runner.id));
    await tx
      .update(runners)
      .set({
        fullName: anon,
        nickname: anon,
        handle: `deleted_${runner.id}`,
        phone: "",
        province: "",
        birthDate: "1900-01-01",
        gender: "other",
        profileHidden: true,
        avatarPath: null,
        isAdmin: false,
        deletedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(runners.id, runner.id));
  });
}
