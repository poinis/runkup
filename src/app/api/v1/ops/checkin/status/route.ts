import { handler, ok } from "@/lib/api";
import { stationStatus } from "@/services/ops-checkin";

export const dynamic = "force-dynamic";

// GET (header x-ops-token) — รีเฟรชรายชื่อ/สถานะที่จุด
export const GET = handler(async (req) => ok(await stationStatus(req.headers.get("x-ops-token") ?? "")));
