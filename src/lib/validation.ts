import { z } from "zod";
import { ApiError } from "./api";

// กฎ Handle: a-z 0-9 _ ยาว 3-20 (เก็บตัวพิมพ์เล็ก)
export const handleSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9_]{3,20}$/, "handle ต้องเป็น a-z, 0-9, _ ยาว 3-20 ตัว");

export const emailSchema = z.string().trim().toLowerCase().email();
export const passwordSchema = z.string().min(8, "รหัสผ่านอย่างน้อย 8 ตัว").max(200);
export const genderSchema = z.enum(["male", "female", "other"]);
export const phoneSchema = z.string().trim().regex(/^[0-9+\-() ]{8,20}$/, "เบอร์โทรไม่ถูกต้อง");
export const isoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "วันที่ต้องเป็น YYYY-MM-DD");

// parse body เป็น schema ถ้าไม่ผ่าน → ApiError 400 bad_request พร้อมข้อความแรก
export async function parseBody<T extends z.ZodTypeAny>(req: Request, schema: T): Promise<z.infer<T>> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw new ApiError(400, "bad_request", "body ต้องเป็น JSON");
  }
  const result = schema.safeParse(raw);
  if (!result.success) {
    const first = result.error.issues[0];
    const where = first.path.length ? `${first.path.join(".")}: ` : "";
    throw new ApiError(400, "bad_request", `${where}${first.message}`);
  }
  return result.data;
}
