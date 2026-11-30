// maplibre-gl v6 โหลด worker จากไฟล์แยก (หาข้าง bundle ซึ่ง Next ไม่ได้เสิร์ฟ) → คัดลอกไว้ใน public/vendor
// รันอัตโนมัติก่อน dev/build (predev/prebuild) · ชื่อไฟล์มีเลขเวอร์ชันกันแคชเก่า
import { copyFileSync, mkdirSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pkg = JSON.parse(readFileSync(join(root, "node_modules/maplibre-gl/package.json"), "utf8"));
const dir = join(root, "public/vendor");
mkdirSync(dir, { recursive: true });
for (const f of readdirSync(dir)) if (f.startsWith("maplibre-gl-worker-")) rmSync(join(dir, f));
copyFileSync(join(root, "node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs"), join(dir, `maplibre-gl-worker-${pkg.version}.mjs`));
console.log(`maplibre worker ${pkg.version} → public/vendor`);
