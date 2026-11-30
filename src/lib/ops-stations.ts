// ประเภทจุดประจำการ + ฝ่ายตั้งต้น (ยกจาก RunOps points.js) — ใช้ทั้ง client และ server

export type StationKind = "water" | "medical" | "traffic" | "patrol" | "marshal" | "baggage" | "food" | "finish" | "other";

export const STATION_KINDS: Record<StationKind, { label: string; icon: string; color: string; team: string; prefix: string }> = {
  water: { label: "จุดน้ำ", icon: "💧", color: "#0284c7", team: "volunteer", prefix: "W" },
  medical: { label: "จุดพยาบาล", icon: "✚", color: "#dc2626", team: "medical", prefix: "M" },
  traffic: { label: "จราจร / ทางแยก", icon: "👮", color: "#1e3a8a", team: "police", prefix: "" },
  patrol: { label: "สายตรวจ", icon: "🚔", color: "#334155", team: "police", prefix: "" },
  marshal: { label: "มาร์แชล", icon: "🚩", color: "#ea580c", team: "course", prefix: "S" },
  baggage: { label: "รับฝากของ", icon: "🎒", color: "#7c3aed", team: "volunteer", prefix: "B" },
  food: { label: "อาหาร / เกลือแร่", icon: "🍌", color: "#ca8a04", team: "volunteer", prefix: "A" },
  finish: { label: "ปล่อยตัว / เส้นชัย", icon: "🏁", color: "#16a34a", team: "volunteer", prefix: "F" },
  other: { label: "อื่นๆ", icon: "●", color: "#64748b", team: "course", prefix: "X" },
};
export const KIND_KEYS = Object.keys(STATION_KINDS) as StationKind[];

// ฝ่ายตั้งต้น (ticket 04 ให้ผู้จัดเพิ่ม/แก้ต่องาน)
export const DEFAULT_TEAMS: { key: string; name: string; color: string }[] = [
  { key: "police", name: "ตำรวจ", color: "#1e3a8a" },
  { key: "course", name: "ทีมเส้นทาง", color: "#ea580c" },
  { key: "volunteer", name: "อาสาสมัคร", color: "#0284c7" },
  { key: "medical", name: "แพทย์", color: "#dc2626" },
];
export const teamName = (key: string) => DEFAULT_TEAMS.find((t) => t.key === key)?.name ?? key;

export const OFF_ROUTE_M = 150; // ห่างเส้นเกินนี้ = ไม่อยู่บนเส้นทาง (km_mark = null)
export const DEFAULT_RADIUS_M = 150;
