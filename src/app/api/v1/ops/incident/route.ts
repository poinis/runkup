import { ApiError, handler, ok } from "@/lib/api";
import { LIMITS, rateLimit } from "@/lib/rate-limit";
import { reportIncident } from "@/services/ops-checkin";

export const dynamic = "force-dynamic";

const num = (v: FormDataEntryValue | null) => (v === null || v === "" ? null : Number(v));

// POST multipart: token, kind, note?, lat?, lng?, crewId?, photo?
export const POST = handler(async (req) => {
  rateLimit(req, "opsIncident", LIMITS.opsIncident.limit, LIMITS.opsIncident.windowMs);
  const form = await req.formData().catch(() => null);
  if (!form) throw new ApiError(400, "bad_request", "ต้องส่งแบบ multipart/form-data");
  const photo = form.get("photo");
  const r = await reportIncident({
    token: String(form.get("token") ?? ""),
    kind: String(form.get("kind") ?? ""),
    note: String(form.get("note") ?? "") || null,
    lat: num(form.get("lat")),
    lng: num(form.get("lng")),
    crewId: num(form.get("crewId")),
    photo: photo instanceof File && photo.size > 0 ? photo : null,
  });
  return ok(r, { status: 201 });
});
