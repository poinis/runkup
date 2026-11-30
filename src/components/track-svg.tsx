// เส้นทางวิ่งแบบ SVG เบา ๆ สำหรับการ์ด (ไม่โหลดแผนที่) — ปรับ scale ให้พอดีกรอบ

// แปลงพิกัด [lng, lat][] → จุดบน viewBox W×H (แก้ความบิดของลองจิจูดตามละติจูด)
export function projectCoords(coordinates: [number, number][], W: number, H: number, pad: number): string[] {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [lng, lat] of coordinates) {
    if (lng < minX) minX = lng;
    if (lng > maxX) maxX = lng;
    if (lat < minY) minY = lat;
    if (lat > maxY) maxY = lat;
  }
  const kx = Math.cos((((minY + maxY) / 2) * Math.PI) / 180);
  const spanX = Math.max((maxX - minX) * kx, 1e-6);
  const spanY = Math.max(maxY - minY, 1e-6);
  const scale = Math.min((W - pad * 2) / spanX, (H - pad * 2) / spanY);
  const offX = (W - spanX * scale) / 2;
  const offY = (H - spanY * scale) / 2;
  return coordinates.map(([lng, lat]) => `${(offX + (lng - minX) * kx * scale).toFixed(1)},${(offY + (maxY - lat) * scale).toFixed(1)}`);
}

export function TrackSvg({ coordinates, className = "", stroke = "#8cf53b" }: { coordinates: [number, number][]; className?: string; stroke?: string }) {
  if (coordinates.length < 2) return <div className={`map-grid ${className}`} aria-hidden="true" />;
  const W = 360;
  const H = 150;
  const pts = projectCoords(coordinates, W, H, 14);
  const [sx, sy] = pts[0].split(",");
  const [ex, ey] = pts[pts.length - 1].split(",");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={`map-grid block h-auto w-full ${className}`} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      <polyline points={pts.join(" ")} fill="none" stroke="rgba(10,17,48,.35)" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" />
      <polyline points={pts.join(" ")} fill="none" stroke={stroke} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={sx} cy={sy} r="5" fill="#0a1130" stroke={stroke} strokeWidth="2.5" />
      <circle cx={ex} cy={ey} r="5" fill="#ff6a13" stroke="#0a1130" strokeWidth="2" />
    </svg>
  );
}

// ลายเส้นทางโปร่งสำหรับพื้นหลังโปสเตอร์หน้างาน: ใช้เส้นทางจริงถ้ามี ไม่งั้นเป็นเส้นโค้งสัญลักษณ์
export function PosterSketch({ coordinates }: { coordinates?: [number, number][] }) {
  const W = 390;
  const H = 300;
  const d =
    coordinates && coordinates.length > 1
      ? `M${projectCoords(coordinates, W, H, 40).join(" L")}`
      : "M-20 260 C80 180 160 280 240 170 S360 110 420 160";
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="absolute inset-0 h-full w-full" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <path d={d} fill="none" stroke="#0a1130" strokeWidth="54" strokeLinecap="round" strokeLinejoin="round" opacity=".12" />
      <path d={d} fill="none" stroke="#f3f2ec" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" opacity=".9" />
    </svg>
  );
}
