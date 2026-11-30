"use client";

import { useEffect, useState } from "react";
import { getMessages } from "@/i18n";
import { fmtDateTime } from "@/lib/format";

const m = getMessages();

// นับถอยหลังเวลาชำระเงิน
export function Countdown({ until }: { until: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const ms = Math.max(0, new Date(until).getTime() - now);
  const h = Math.floor(ms / 3_600_000);
  const mm = Math.floor((ms % 3_600_000) / 60_000);
  const ss = Math.floor((ms % 60_000) / 1000);
  return (
    <div>
      <div className="font-display text-4xl font-bold tabular-nums">
        {h}:{String(mm).padStart(2, "0")}:{String(ss).padStart(2, "0")}
      </div>
      <div className="text-xs text-smoke">
        {m.reg.deadline} {fmtDateTime(until)}
      </div>
    </div>
  );
}
