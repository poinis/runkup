// ปุ่ม LINE ตามแนวทางแบรนด์ LINE (เขียว #06C755)
export function LineButton({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a
      href={href}
      className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#06C755] px-4 py-3 text-base font-semibold text-white hover:bg-[#05b34c]"
    >
      <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
        <path d="M12 2C6.48 2 2 5.64 2 10.13c0 4.02 3.56 7.39 8.37 8.03.33.07.77.22.88.5.1.26.07.66.03.92l-.14.85c-.04.26-.2 1 .88.55 1.08-.46 5.82-3.43 7.94-5.87C21.43 13.5 22 11.9 22 10.13 22 5.64 17.52 2 12 2zm-3.1 10.73H6.9a.53.53 0 0 1-.53-.52V8.56a.53.53 0 0 1 1.05 0v3.12H8.9a.53.53 0 0 1 0 1.05zm1.66-.52a.53.53 0 0 1-1.05 0V8.56a.53.53 0 0 1 1.05 0v3.65zm4.52 0a.52.52 0 0 1-.36.5.5.5 0 0 1-.17.03.52.52 0 0 1-.42-.21l-1.92-2.61v2.29a.53.53 0 0 1-1.05 0V8.56a.52.52 0 0 1 .36-.5.56.56 0 0 1 .59.18l1.92 2.62V8.56a.53.53 0 0 1 1.05 0v3.65zm3.03-2.35a.53.53 0 0 1 0 1.05h-1.47v.78h1.47a.53.53 0 0 1 0 1.05h-2a.53.53 0 0 1-.52-.53V8.56a.53.53 0 0 1 .52-.52h2a.53.53 0 0 1 0 1.05h-1.47v.77h1.47z" />
      </svg>
      {children}
    </a>
  );
}
