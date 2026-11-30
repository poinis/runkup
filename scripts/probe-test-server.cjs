// ดีบัก harness: ทุก 5 วิ ยิง /api/v1/health ไปที่ dev server ทดสอบ (3141) + บันทึก CPU/RAM ของ node ที่ฟังพอร์ตนั้น
// ใช้: node scripts/probe-test-server.cjs <seconds>
const { execSync } = require("node:child_process");
const seconds = Number(process.argv[2] ?? 900);
const started = Date.now();
let prevCpu = new Map();

function nodeProcs() {
  try {
    const out = execSync('powershell -NoProfile -Command "Get-Process node | Select-Object Id,CPU,WorkingSet64 | ConvertTo-Json -Compress"', { encoding: "utf8", timeout: 20000 });
    const arr = JSON.parse(out);
    return (Array.isArray(arr) ? arr : [arr]).map((p) => ({ id: p.Id, cpu: p.CPU, mem: Math.round(p.WorkingSet64 / 1048576) }));
  } catch {
    return [];
  }
}

async function tick() {
  const t0 = Date.now();
  let status = "hang";
  try {
    const ctrl = new AbortController();
    const to = setTimeout(() => ctrl.abort(), 4500);
    const r = await fetch("http://127.0.0.1:3141/api/v1/health", { signal: ctrl.signal });
    clearTimeout(to);
    status = String(r.status);
  } catch (e) {
    status = e.name === "AbortError" ? "TIMEOUT>4.5s" : `ERR ${e.code ?? e.message}`;
  }
  const ms = Date.now() - t0;
  const procs = nodeProcs();
  const busy = procs
    .map((p) => {
      const d = p.cpu - (prevCpu.get(p.id) ?? p.cpu);
      prevCpu.set(p.id, p.cpu);
      return d > 0.5 ? `${p.id}:+${d.toFixed(1)}s/${p.mem}MB` : null;
    })
    .filter(Boolean)
    .join(" ");
  console.log(`${new Date().toISOString()} health=${status} ${ms}ms busy[${busy}]`);
}
(async () => {
  while (Date.now() - started < seconds * 1000) {
    await tick();
    await new Promise((r) => setTimeout(r, 5000));
  }
})();
