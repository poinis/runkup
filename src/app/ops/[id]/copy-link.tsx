"use client";

import { useState } from "react";

export function CopyLink({ url }: { url: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(url);
          setDone(true);
          window.setTimeout(() => setDone(false), 1500);
        } catch {
          prompt("คัดลอกลิงก์", url);
        }
      }}
      className="h-9 rounded-full border border-bone-2 bg-surface px-3 text-sm font-semibold"
    >
      {done ? "คัดลอกแล้ว" : "คัดลอกลิงก์"}
    </button>
  );
}
