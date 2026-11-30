import { LogoMark } from "./logo";

// การ์ด BIB: ตัวแทน Runner ID — จุดจำของ RunKup
// ใช้ทั้งหน้า /me และโปรไฟล์สาธารณะ; ขอบส้ม + เลขใหญ่ Kanit + รูปขอบส้ม
export function BibCard({
  runnerId,
  nickname,
  handle,
  line,
  size = "md",
  avatarUrl,
}: {
  runnerId: string;
  nickname: string;
  handle: string;
  line?: string;
  size?: "md" | "lg";
  avatarUrl?: string | null;
}) {
  const num = runnerId.replace(/^RK-/, "");
  return (
    <div className={`bib-card ${size === "lg" ? "px-8 pt-8 pb-6" : "px-6 pt-7 pb-5"}`}>
      <span className="bib-hole" />
      <div className="flex items-center justify-between text-[11px] font-semibold tracking-wide text-smoke">
        <span className="flex items-center gap-1">
          <LogoMark size={16} /> RUNKUP
        </span>
        <span>RUNNER ID</span>
      </div>
      <div className={`font-display mt-1 font-bold leading-none tabular-nums text-ink ${size === "lg" ? "text-7xl" : "text-6xl"}`}>
        {num}
      </div>
      <div className="mt-3 flex items-end justify-between gap-3 border-t-2 border-bib pt-3">
        {avatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={avatarUrl} alt="" className={`shrink-0 rounded-full border-2 border-bib object-cover ${size === "lg" ? "h-16 w-16" : "h-12 w-12"}`} />
        ) : (
          <span
            className={`flex shrink-0 items-center justify-center rounded-full bg-bib font-display font-bold text-navy ${size === "lg" ? "h-16 w-16 text-2xl" : "h-12 w-12 text-lg"}`}
          >
            {nickname.slice(0, 1)}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <div className="font-display truncate text-xl font-bold leading-tight">{nickname}</div>
          <div className="truncate text-sm text-smoke">@{handle}</div>
        </div>
        {line ? <div className="shrink-0 rounded-md bg-lime px-2 py-0.5 text-xs font-semibold text-navy">{line}</div> : null}
      </div>
    </div>
  );
}
