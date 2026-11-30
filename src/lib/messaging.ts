// ช่องทางส่งข้อความจริง: LINE Messaging API (push) และอีเมล (Resend HTTP API)
// NOTIFY_MOCK=1 → ไม่ส่งจริง (ใช้ใน test) แต่ถือว่าส่งสำเร็จ

export type SendResult = { ok: true } | { ok: false; error: string };

export function lineMessagingConfigured(): boolean {
  return process.env.NOTIFY_MOCK === "1" || Boolean(process.env.LINE_MESSAGING_TOKEN);
}
export function emailConfigured(): boolean {
  return process.env.NOTIFY_MOCK === "1" || Boolean(process.env.RESEND_API_KEY);
}

export async function sendLinePush(lineUserId: string, text: string): Promise<SendResult> {
  if (process.env.NOTIFY_MOCK === "1") return { ok: true };
  const token = process.env.LINE_MESSAGING_TOKEN;
  if (!token) return { ok: false, error: "LINE_MESSAGING_TOKEN not set" };
  const res = await fetch("https://api.line.me/v2/bot/message/push", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify({ to: lineUserId, messages: [{ type: "text", text }] }),
  });
  if (!res.ok) return { ok: false, error: `LINE push ${res.status}: ${(await res.text()).slice(0, 200)}` };
  return { ok: true };
}

export async function sendEmail(to: string, subject: string, text: string): Promise<SendResult> {
  if (process.env.NOTIFY_MOCK === "1") return { ok: true };
  const key = process.env.RESEND_API_KEY;
  if (!key) return { ok: false, error: "RESEND_API_KEY not set" };
  const from = process.env.EMAIL_FROM ?? "RunKup <no-reply@runkup.com>";
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
    body: JSON.stringify({ from, to: [to], subject, text }),
  });
  if (!res.ok) return { ok: false, error: `email ${res.status}: ${(await res.text()).slice(0, 200)}` };
  return { ok: true };
}
