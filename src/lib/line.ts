// LINE Login (OAuth 2.1 / OpenID Connect) — https://developers.line.biz/en/docs/line-login/
// โหมดทดสอบ: LINE_MOCK=1 → code รูปแบบ "mock:<userId>:<displayName>" คืนโปรไฟล์ปลอมโดยไม่เรียก LINE
import { ApiError } from "./api";

export type LineProfile = { userId: string; displayName: string; pictureUrl?: string; email?: string; friend?: boolean | null };

function cfg() {
  const clientId = process.env.LINE_CHANNEL_ID;
  const clientSecret = process.env.LINE_CHANNEL_SECRET;
  const appUrl = process.env.APP_URL ?? "http://localhost:3140";
  return { clientId, clientSecret, redirectUri: `${appUrl}/api/v1/auth/line/callback`, mock: process.env.LINE_MOCK === "1" };
}

export function lineConfigured(): boolean {
  const c = cfg();
  return c.mock || Boolean(c.clientId && c.clientSecret);
}

export function lineAuthorizeUrl(state: string, nonce: string): string {
  const c = cfg();
  if (c.mock) return `${c.redirectUri}?mock=1&state=${encodeURIComponent(state)}`;
  const p = new URLSearchParams({
    response_type: "code",
    client_id: c.clientId ?? "",
    redirect_uri: c.redirectUri,
    state,
    scope: "profile openid",
    nonce,
    bot_prompt: "normal",
  });
  return `https://access.line.me/oauth2/v2.1/authorize?${p}`;
}

// ตรวจ id_token ที่ได้จาก LIFF (liff.getIDToken) กับ LINE → โปรไฟล์
// mock: "mock:<userId>:<displayName>"
export async function lineVerifyIdToken(idToken: string): Promise<LineProfile> {
  const c = cfg();
  if (c.mock) {
    const [tag, userId, displayName] = idToken.split(":");
    if (tag !== "mock" || !userId) throw new ApiError(401, "line_failed", "id_token ไม่ถูกต้อง");
    return { userId, displayName: displayName || "LINE User" };
  }
  const verifyRes = await fetch("https://api.line.me/oauth2/v2.1/verify", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ id_token: idToken, client_id: c.clientId ?? "" }),
  });
  if (!verifyRes.ok) throw new ApiError(401, "line_failed", "ยืนยันตัวตนกับ LINE ไม่สำเร็จ");
  const claims = (await verifyRes.json()) as { sub: string; name?: string; picture?: string; email?: string };
  return { userId: claims.sub, displayName: claims.name ?? "LINE User", pictureUrl: claims.picture, email: claims.email };
}

// เป็นเพื่อนกับ LINE OA ที่ผูกกับช่อง Login ไหม (ต้องใช้ access token ของผู้ใช้ตอนล็อกอิน)
async function lineFriendship(accessToken: string): Promise<boolean | null> {
  try {
    const r = await fetch("https://api.line.me/friendship/v1/status", { headers: { authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(5000) });
    if (!r.ok) return null;
    return Boolean(((await r.json()) as { friendFlag?: boolean }).friendFlag);
  } catch {
    return null;
  }
}

export type LineBotProfile = { displayName: string; pictureUrl?: string; statusMessage?: string; language?: string };
// โปรไฟล์ล่าสุดผ่าน Messaging API (ได้เฉพาะคนที่เป็นเพื่อน OA และไม่บล็อก) — null = ไม่ใช่เพื่อน/บล็อก
export async function lineBotProfile(userId: string): Promise<LineBotProfile | null> {
  if (process.env.LINE_MOCK === "1") return { displayName: `LINE ${userId}`, statusMessage: "mock", language: "th" };
  const tok = process.env.LINE_MESSAGING_TOKEN;
  if (!tok) throw new ApiError(503, "line_not_configured", "ยังไม่ได้ตั้งค่า LINE Messaging API");
  const r = await fetch(`https://api.line.me/v2/bot/profile/${encodeURIComponent(userId)}`, { headers: { authorization: `Bearer ${tok}` }, signal: AbortSignal.timeout(8000) });
  if (r.status === 404) return null;
  if (!r.ok) throw new ApiError(502, "line_failed", `LINE ตอบ ${r.status}`);
  return (await r.json()) as LineBotProfile;
}

// แลก code → โปรไฟล์ที่ยืนยันแล้ว (ตรวจ id_token กับ LINE พร้อม nonce)
export async function lineExchangeCode(code: string, nonce: string): Promise<LineProfile> {
  const c = cfg();
  if (c.mock) {
    const [tag, userId, displayName] = code.split(":");
    if (tag !== "mock" || !userId) throw new Error("invalid mock code");
    return { userId, displayName: displayName || "LINE User" };
  }
  const tokenRes = await fetch("https://api.line.me/oauth2/v2.1/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: c.redirectUri,
      client_id: c.clientId ?? "",
      client_secret: c.clientSecret ?? "",
    }),
  });
  if (!tokenRes.ok) throw new Error(`LINE token exchange failed: ${tokenRes.status} ${await tokenRes.text()}`);
  const token = (await tokenRes.json()) as { id_token?: string; access_token?: string };
  if (!token.id_token) throw new Error("LINE did not return id_token");

  const verifyRes = await fetch("https://api.line.me/oauth2/v2.1/verify", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ id_token: token.id_token, client_id: c.clientId ?? "", nonce }),
  });
  if (!verifyRes.ok) throw new Error(`LINE id_token verify failed: ${verifyRes.status} ${await verifyRes.text()}`);
  const claims = (await verifyRes.json()) as { sub: string; name?: string; picture?: string; email?: string };
  return { userId: claims.sub, displayName: claims.name ?? "LINE User", pictureUrl: claims.picture, email: claims.email, friend: token.access_token ? await lineFriendship(token.access_token) : null };
}
