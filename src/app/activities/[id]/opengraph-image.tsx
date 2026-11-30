import { ImageResponse } from "next/og";
import { projectCoords } from "@/components/track-svg";
import { fmtDuration, fmtKm2, fmtPace } from "@/lib/format";
import { getActivity } from "@/services/activities";
import { getRunnerById } from "@/services/runners";

export const runtime = "nodejs";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// ภาพตอนแชร์การซ้อมไป LINE/Facebook/X: เส้นทาง + ระยะ/เพซ/เวลา บนพื้นกรมท่า
// ฟอนต์ Kanit โหลดจาก Google Fonts ตอน render (cache ใน process)
let kanit: ArrayBuffer | null = null;
async function loadKanit(): Promise<ArrayBuffer | null> {
  if (kanit) return kanit;
  try {
    const css = await fetch("https://fonts.googleapis.com/css2?family=Kanit:wght@600&display=swap", { headers: { "user-agent": "Mozilla/5.0" } }).then((r) => r.text());
    const url = /src: url\(([^)]+\.(?:ttf|woff))\)/.exec(css)?.[1];
    if (!url) return null;
    kanit = await fetch(url).then((r) => r.arrayBuffer());
    return kanit;
  } catch {
    return null;
  }
}

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const a = await getActivity(Number(id));
  const owner = a ? await getRunnerById(a.runnerId) : undefined;
  const visible = a && owner && a.visibility === "public" && !owner.profileHidden;
  const font = await loadKanit();
  const fonts = font ? [{ name: "Kanit", data: font, weight: 600 as const, style: "normal" as const }] : [];
  const family = font ? "Kanit" : "sans-serif";

  if (!visible) {
    return new ImageResponse(
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#0a1130", color: "#f3f2ec", fontFamily: family, fontSize: 72 }}>
        Runk<span style={{ color: "#ff6a13" }}>up</span>
      </div>,
      { ...size, fonts },
    );
  }

  const pace = a.distanceM > 0 ? Math.round(a.movingTimeSec / (a.distanceM / 1000)) : 0;
  const pts = a.coordinates.length > 1 ? projectCoords(a.coordinates, 520, 420, 30) : [];
  const d = pts.length ? `M${pts.join(" L")}` : "";

  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", background: "#0a1130", color: "#f3f2ec", fontFamily: family, padding: 56 }}>
      <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", flex: 1, paddingRight: 40 }}>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", fontSize: 28, color: "#a9b2d6" }}>{`${owner.nickname} · @${owner.handle}`}</div>
          <div style={{ display: "flex", fontSize: 64, lineHeight: 1.1, marginTop: 8 }}>{a.title}</div>
        </div>
        <div style={{ display: "flex", gap: 40 }}>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ fontSize: 22, color: "#a9b2d6" }}>ระยะทาง</div>
            <div style={{ fontSize: 60, color: "#8cf53b" }}>{`${fmtKm2(a.distanceM)} กม.`}</div>
          </div>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ fontSize: 22, color: "#a9b2d6" }}>เพซ</div>
            <div style={{ fontSize: 60 }}>{fmtPace(pace)}</div>
          </div>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ fontSize: 22, color: "#a9b2d6" }}>เวลา</div>
            <div style={{ fontSize: 60 }}>{fmtDuration(a.movingTimeSec)}</div>
          </div>
        </div>
        <div style={{ display: "flex", fontSize: 30 }}>
          Runk<span style={{ color: "#ff6a13" }}>up</span>
          <span style={{ color: "#a9b2d6", marginLeft: 16 }}>runkup.com</span>
        </div>
      </div>
      <div style={{ display: "flex", width: 520, height: 518, borderRadius: 28, background: "#141c42", alignItems: "center", justifyContent: "center" }}>
        {d ? (
          <svg width="520" height="420" viewBox="0 0 520 420">
            <path d={d} fill="none" stroke="#223060" strokeWidth="18" strokeLinecap="round" strokeLinejoin="round" />
            <path d={d} fill="none" stroke="#8cf53b" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        ) : (
          <div style={{ fontSize: 120, color: "#8cf53b" }}>{fmtKm2(a.distanceM)}</div>
        )}
      </div>
    </div>,
    { ...size, fonts },
  );
}
