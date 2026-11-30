/* eslint-disable @next/next/no-img-element */
// โลโก้ RunKup ต้นฉบับ (ผู้ใช้ส่งมา) ตัดพื้นเป็น PNG ใส 2 เวอร์ชัน: light (ตัว Runk กรมท่า) / dark (ตัว Runk ขาว)
// สลับตามโหมดด้วย CSS (.logo-light / .logo-dark ใน globals.css)

// ตัวนักวิ่งอย่างเดียว ใช้ในการ์ด BIB / ที่แคบ ๆ
export function LogoMark({ size = 28, className = "" }: { size?: number; className?: string }) {
  return (
    <span className={`inline-block shrink-0 ${className}`} style={{ width: size, height: size }} aria-hidden="true">
      <img src="/brand/mark-light.png" alt="" width={size} height={size} className="logo-light block" />
      <img src="/brand/mark-dark.png" alt="" width={size} height={size} className="logo-dark block" />
    </span>
  );
}

// โลโก้เต็ม (นักวิ่ง + Runkup)
export function Logo({ size = "md" }: { size?: "md" | "lg" }) {
  const h = size === "lg" ? 72 : 44;
  return (
    <span className="inline-block" style={{ height: h }}>
      <img src="/brand/runkup-light.png" alt="RunKup" height={h} className="logo-light block w-auto" style={{ height: h }} />
      <img src="/brand/runkup-dark.png" alt="RunKup" height={h} className="logo-dark block w-auto" style={{ height: h }} />
    </span>
  );
}
