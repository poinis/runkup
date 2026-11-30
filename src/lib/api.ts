import { NextResponse } from "next/server";

// รูปแบบ response กลางของ /api/v1/* — Flutter จะแมปจาก error.code ที่เป็นสตริงคงที่
export type ApiErrorCode =
  | "bad_request"
  | "unauthorized"
  | "forbidden"
  | "not_found"
  | "conflict"
  | "internal";

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: ApiErrorCode | (string & {}),
    message: string,
  ) {
    super(message);
  }
}

export function ok<T>(data: T, init?: ResponseInit) {
  return NextResponse.json({ data }, init);
}

export function fail(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message } }, { status });
}

// ห่อ route handler ให้ throw ApiError แล้วกลายเป็น JSON error อัตโนมัติ
export function handler<Ctx>(
  fn: (req: Request, ctx: Ctx) => Promise<Response>,
): (req: Request, ctx: Ctx) => Promise<Response> {
  return async (req, ctx) => {
    try {
      return await fn(req, ctx);
    } catch (err) {
      if (err instanceof ApiError) return fail(err.status, err.code, err.message);
      console.error(err);
      return fail(500, "internal", "เกิดข้อผิดพลาดภายในระบบ");
    }
  };
}
