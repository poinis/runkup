import type { Metadata } from "next";

export const metadata: Metadata = { title: "ไม่มีอินเทอร์เน็ต" };

// service worker เก็บหน้านี้ไว้ แสดงตอนเปิดแอปแล้วไม่มีเน็ต
export default function OfflinePage() {
  return (
    <main className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center px-6 text-center">
      <h1 className="text-3xl font-bold">ไม่มีอินเทอร์เน็ต</h1>
      <p className="mt-2 text-smoke">ต่อเน็ตแล้วลองใหม่อีกครั้ง การซ้อมที่บันทึกไว้แล้วจะไม่หาย</p>
      <a href="/" className="mt-6 inline-flex h-11 items-center rounded-full bg-track px-6 font-semibold text-primary-fg">
        ลองใหม่
      </a>
    </main>
  );
}
