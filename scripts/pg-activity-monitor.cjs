// ดีบัก: โพลล์ pg_stat_activity ของ DB ทดสอบทุก 5 วิ บันทึก session ที่ไม่ idle / รอ lock
// ใช้: node scripts/pg-activity-monitor.cjs <seconds> > out.log
const { Client } = require("pg");
const url = process.env.PG_URL ?? "postgres://runkup:runkup@127.0.0.1:54329/runkup_test";
const seconds = Number(process.argv[2] ?? 900);
const started = Date.now();

async function tick() {
  const c = new Client({ connectionString: url });
  try {
    await c.connect();
    const r = await c.query(
      `select pid, state, wait_event_type, wait_event, now()-xact_start as xact_age, now()-state_change as state_age, left(query,140) q
       from pg_stat_activity where datname='runkup_test' and pid<>pg_backend_pid() and (state<>'idle' or wait_event_type='Lock') order by xact_start`,
    );
    const cnt = await c.query(`select state, count(*)::int n from pg_stat_activity where datname='runkup_test' and pid<>pg_backend_pid() group by state`);
    console.log(`${new Date().toISOString()} conns ${cnt.rows.map((x) => `${x.state ?? "null"}=${x.n}`).join(" ")}`);
    for (const row of r.rows) console.log("  " + JSON.stringify(row));
  } catch (e) {
    console.log(`${new Date().toISOString()} connect-fail ${e.message}`);
  } finally {
    await c.end().catch(() => {});
  }
}
(async () => {
  while (Date.now() - started < seconds * 1000) {
    await tick();
    await new Promise((r) => setTimeout(r, 5000));
  }
})();
