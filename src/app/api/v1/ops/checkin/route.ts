import { ApiError, handler, ok } from "@/lib/api";
import { checkIn } from "@/services/ops-checkin";

export const dynamic = "force-dynamic";

const num = (v: FormDataEntryValue | null) => (v === null || v === "" ? NaN : Number(v));

// POST multipart: token, crewId, lat, lng, accuracy?, device?, photo (รูปตอนเช็กอิน)
export const POST = handler(async (req) => {
  const form = await req.formData().catch(() => null);
  if (!form) throw new ApiError(400, "bad_request", "ต้องส่งแบบ multipart/form-data");
  const photo = form.get("photo");
  const r = await checkIn({
    token: String(form.get("token") ?? ""),
    crewId: Number(form.get("crewId")),
    lat: num(form.get("lat")),
    lng: num(form.get("lng")),
    accuracyM: Number(form.get("accuracy")) || null,
    device: String(form.get("device") ?? "") || null,
    photo: photo instanceof File && photo.size > 0 ? photo : null,
  });
  return ok(r, { status: 201 });
});
