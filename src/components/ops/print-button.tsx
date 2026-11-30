"use client";

export function PrintButton({ label = "พิมพ์" }: { label?: string }) {
  return (
    <button type="button" onClick={() => window.print()} className="h-10 rounded-full bg-navy px-5 text-sm font-semibold text-[#f3f2ec] print:hidden">
      {label}
    </button>
  );
}
