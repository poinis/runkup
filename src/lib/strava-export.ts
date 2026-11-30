// อ่านไฟล์ส่งออกบัญชี Strava (export_xxxx.zip → activities.csv + activities/<id>.<gpx|tcx|fit>[.gz])
// ฟังก์ชันล้วน ใช้ได้ทั้งในเบราว์เซอร์และเทสต์

export type ExportKind = "run" | "walk" | "other";

export type ExportItem = {
  stravaId: string;
  title: string;
  note: string | null;
  type: string;
  kind: ExportKind;
  startedAt: string | null; // ISO (UTC) — ใช้กับกิจกรรมที่ไม่มีไฟล์
  distanceM: number | null;
  movingTimeSec: number | null;
  filename: string | null; // path ใน zip เช่น "activities/123.fit.gz"
};

// CSV ตาม RFC 4180: ช่องมี "" ครอบได้, "" แทน " , ขึ้นบรรทัดใหม่ในช่องได้
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  const s = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (inQuotes) {
      if (c === '"') {
        if (s[i + 1] === '"') {
          field += '"';
          i++;
        } else inQuotes = false;
      } else field += c;
    } else if (c === '"') inQuotes = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((f) => f.trim() !== ""));
}

const RUN = new Set(["run", "trail run", "virtual run", "วิ่ง", "วิ่งเทรล", "วิ่งเสมือนจริง"]);
const WALK = new Set(["walk", "hike", "เดิน", "เดินป่า", "เดินเขา"]);

export function kindOf(type: string): ExportKind {
  const t = type.trim().toLowerCase();
  if (RUN.has(t)) return "run";
  if (WALK.has(t)) return "walk";
  return "other";
}

const MONTHS: Record<string, number> = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };

// "Nov 1, 2026, 11:10:00 PM" (เวลา UTC ตามไฟล์ส่งออก) → ISO; รูปแบบอื่นลอง Date.parse
export function parseStravaDate(v: string): string | null {
  const m = v.trim().match(/^([A-Za-z]{3})[a-z]*\.? (\d{1,2}), (\d{4}),? (\d{1,2}):(\d{2}):(\d{2}) ?(AM|PM)?$/i);
  if (m) {
    const mon = MONTHS[m[1].toLowerCase()];
    if (mon !== undefined) {
      let h = Number(m[4]) % 12;
      if (!m[7]) h = Number(m[4]);
      else if (m[7].toUpperCase() === "PM") h += 12;
      return new Date(Date.UTC(Number(m[3]), mon, Number(m[2]), h, Number(m[5]), Number(m[6]))).toISOString();
    }
  }
  const t = Date.parse(v);
  return Number.isNaN(t) ? null : new Date(t).toISOString();
}

const toNum = (v: string | undefined) => {
  if (v === undefined || v.trim() === "") return null;
  const n = Number(v.replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
};

// แถวใน activities.csv → รายการนำเข้า (หัวคอลัมน์ซ้ำ "Distance": ตัวแรก = กม., ตัวหลัง = เมตร)
export function readActivitiesCsv(text: string): ExportItem[] {
  const rows = parseCsv(text);
  if (rows.length < 2) return [];
  const head = rows[0].map((h) => h.trim());
  const idx = (name: string) => head.indexOf(name);
  const all = (name: string) => head.map((h, i) => (h === name ? i : -1)).filter((i) => i >= 0);
  const iId = idx("Activity ID");
  const iDate = idx("Activity Date");
  const iName = idx("Activity Name");
  const iType = idx("Activity Type");
  const iDesc = idx("Activity Description");
  const iFile = idx("Filename");
  const iMoving = idx("Moving Time");
  const iElapsed = idx("Elapsed Time");
  const iDist = all("Distance");
  if (iId < 0 || iType < 0) throw new Error("activities.csv ไม่ใช่รูปแบบของ Strava (ไม่พบคอลัมน์ Activity ID / Activity Type)");

  return rows.slice(1).flatMap((r): ExportItem[] => {
    const stravaId = (r[iId] ?? "").trim();
    if (!/^\d+$/.test(stravaId)) return [];
    const type = (r[iType] ?? "").trim();
    const km = iDist.length ? toNum(r[iDist[0]]) : null;
    const meters = iDist.length > 1 ? toNum(r[iDist[iDist.length - 1]]) : null;
    const distanceM = meters !== null && meters > 0 ? Math.round(meters) : km !== null ? Math.round(km * 1000) : null;
    const moving = iMoving >= 0 ? toNum(r[iMoving]) : null;
    const elapsed = iElapsed >= 0 ? toNum(r[iElapsed]) : null;
    const file = iFile >= 0 ? (r[iFile] ?? "").trim() : "";
    const desc = iDesc >= 0 ? (r[iDesc] ?? "").trim() : "";
    return [
      {
        stravaId,
        title: (iName >= 0 ? r[iName] : "").trim() || "การซ้อมจาก Strava",
        note: desc || null,
        type,
        kind: kindOf(type),
        startedAt: iDate >= 0 ? parseStravaDate(r[iDate] ?? "") : null,
        distanceM,
        movingTimeSec: moving !== null && moving > 0 ? Math.round(moving) : elapsed !== null && elapsed > 0 ? Math.round(elapsed) : null,
        filename: file || null,
      },
    ];
  });
}

// "activities/123.fit.gz" → { name: "123.fit", gz: true }
export function trackFileName(path: string): { name: string; gz: boolean } {
  const base = path.split("/").pop() ?? path;
  return base.toLowerCase().endsWith(".gz") ? { name: base.slice(0, -3), gz: true } : { name: base, gz: false };
}
