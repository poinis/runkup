// จัดรูปแบบวันที่/ระยะทางแบบไทย (ใช้ได้ทั้ง server และ client)
const TZ = "Asia/Bangkok";

export function fmtDateTime(d: Date | string): string {
  return new Intl.DateTimeFormat("th-TH", { dateStyle: "medium", timeStyle: "short", timeZone: TZ }).format(new Date(d));
}

export function fmtDate(d: Date | string): string {
  return new Intl.DateTimeFormat("th-TH", { dateStyle: "medium", timeZone: TZ }).format(new Date(d));
}

export function fmtKm(meters: number | null | undefined): string {
  if (!meters) return "-";
  const km = meters / 1000;
  return `${Number.isInteger(km) ? km : km.toFixed(1)} กม.`;
}

// แปลง Date → ค่าสำหรับ <input type="datetime-local"> ในเวลาไทย
export function toLocalInput(d: Date | string | null | undefined): string {
  if (!d) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date(d));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}

// ค่า datetime-local (เวลาไทย) → ISO UTC
export function fromLocalInput(v: string): string {
  return new Date(`${v}:00+07:00`).toISOString();
}

// เพซ วินาที/กม. → "5:32"
export function fmtPace(secPerKm: number | null | undefined): string {
  if (!secPerKm || !Number.isFinite(secPerKm)) return "-";
  const mm = Math.floor(secPerKm / 60);
  const ss = Math.round(secPerKm % 60);
  return `${mm}:${String(ss).padStart(2, "0")}`;
}

// ระยะเวลา วินาที → "1:06:40" หรือ "46:12"
export function fmtDuration(sec: number | null | undefined): string {
  if (sec == null) return "-";
  const h = Math.floor(sec / 3600);
  const mm = Math.floor((sec % 3600) / 60);
  const ss = Math.floor(sec % 60);
  return h > 0 ? `${h}:${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")}` : `${mm}:${String(ss).padStart(2, "0")}`;
}

// กม. ทศนิยม 2 ตำแหน่ง (ไม่มีหน่วย) สำหรับตัวเลขใหญ่
export function fmtKm2(meters: number): string {
  return (meters / 1000).toFixed(2);
}
