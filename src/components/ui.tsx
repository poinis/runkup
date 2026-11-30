import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";

// ชิ้นส่วน UI พื้นฐาน (มือถือเป็นหลัก) — สีตาม token ใน globals.css สลับ light/dark ได้
export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium text-ink-2">{label}</span>
      {children}
      {hint ? <span className="mt-1 block text-xs text-smoke">{hint}</span> : null}
    </label>
  );
}

const control =
  "w-full rounded-xl border border-bone-2 bg-surface px-3 py-2.5 text-base text-ink outline-none focus:border-bib focus:ring-2 focus:ring-bib/20 disabled:opacity-60";

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={`${control} ${props.className ?? ""}`} />;
}

export function Select(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={`${control} ${props.className ?? ""}`} />;
}

export function Textarea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={`${control} ${props.className ?? ""}`} />;
}

type ButtonProps = { children: ReactNode; loading?: boolean; variant?: "primary" | "race" | "secondary" | "danger" } & ButtonHTMLAttributes<HTMLButtonElement>;

const variants = {
  primary: "bg-track text-primary-fg hover:bg-track-2",
  race: "bg-bib text-navy hover:bg-bib-2",
  secondary: "bg-surface text-ink border border-bone-2 hover:border-smoke",
  danger: "bg-surface text-danger border border-danger/40 hover:bg-danger-soft",
};

export function Button({ children, loading, variant = "primary", ...rest }: ButtonProps) {
  return (
    <button
      {...rest}
      disabled={loading || rest.disabled}
      className={`rounded-full px-5 py-3 text-base font-semibold transition disabled:opacity-50 ${variants[variant]} ${rest.className ?? ""}`}
    >
      {children}
    </button>
  );
}

export function ErrorBox({ message }: { message: string | null }) {
  if (!message) return null;
  return <p role="alert" className="rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-sm text-danger">{message}</p>;
}

// ใช้เฉพาะที่ต้อง "จัดกลุ่ม" จริงๆ ไม่ครอบทุกอย่าง
export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-[var(--radius-card)] border border-bone-2 bg-surface p-5 ${className}`}>{children}</div>;
}

export function PageTitle({ children, sub }: { children: ReactNode; sub?: ReactNode }) {
  return (
    <div className="mb-6">
      <h1 className="text-4xl font-bold leading-none">{children}</h1>
      {sub ? <div className="mt-1 text-sm text-smoke">{sub}</div> : null}
    </div>
  );
}
