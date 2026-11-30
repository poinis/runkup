"use client";

// เรียก /api/v1 จากฝั่ง browser (ใช้ cookie session) คืน data หรือโยน Error พร้อม code
export class ClientApiError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status: number,
  ) {
    super(message);
  }
}

export async function clientApi<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(path, {
    method,
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    credentials: "same-origin",
  });
  const json = (await res.json().catch(() => null)) as { data?: T; error?: { code: string; message: string } } | null;
  if (!res.ok || !json || json.error) {
    throw new ClientApiError(json?.error?.code ?? "internal", json?.error?.message ?? "เกิดข้อผิดพลาด", res.status);
  }
  return json.data as T;
}
