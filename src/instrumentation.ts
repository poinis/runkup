// Next.js instrumentation: ตั้ง timer รัน background jobs ทุก 5 นาทีใน process ของเซิร์ฟเวอร์
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.DISABLE_JOBS === "1") return;
  const { runJobs } = await import("./services/jobs");
  const tick = async () => {
    try {
      const r = await runJobs();
      if (r.expired) console.log(`[jobs] expired ${r.expired} registrations`);
    } catch (err) {
      console.error("[jobs] failed", err);
    }
  };
  setTimeout(tick, 30_000);
  setInterval(tick, 5 * 60_000);
}
