// Google Sign-In (OAuth 2.0 / OpenID Connect) — https://developers.google.com/identity/openid-connect/openid-connect
// โหมดทดสอบ: GOOGLE_MOCK=1 → code รูปแบบ "mock:<sub>:<name>:<email>" คืนโปรไฟล์ปลอมโดยไม่เรียก Google
export type GoogleProfile = { userId: string; displayName: string; pictureUrl?: string; email?: string; emailVerified?: boolean };

function cfg() {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  const appUrl = process.env.APP_URL ?? "http://localhost:3140";
  return { clientId, clientSecret, redirectUri: `${appUrl}/api/v1/auth/google/callback`, mock: process.env.GOOGLE_MOCK === "1" };
}

export function googleConfigured(): boolean {
  const c = cfg();
  return c.mock || Boolean(c.clientId && c.clientSecret);
}

export function googleAuthorizeUrl(state: string, nonce: string): string {
  const c = cfg();
  if (c.mock) return `${c.redirectUri}?mock=1&state=${encodeURIComponent(state)}`;
  const p = new URLSearchParams({
    response_type: "code",
    client_id: c.clientId ?? "",
    redirect_uri: c.redirectUri,
    state,
    scope: "openid email profile",
    nonce,
    prompt: "select_account",
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${p}`;
}

// แลก code → โปรไฟล์ที่ยืนยันแล้ว (ตรวจ id_token ผ่าน tokeninfo ของ Google: aud + nonce + หมดอายุ)
export async function googleExchangeCode(code: string, nonce: string): Promise<GoogleProfile> {
  const c = cfg();
  if (c.mock) {
    const [tag, userId, displayName, email] = code.split(":");
    if (tag !== "mock" || !userId) throw new Error("invalid mock code");
    return { userId, displayName: displayName || "Google User", email: email || undefined, emailVerified: Boolean(email) };
  }
  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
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
  if (!tokenRes.ok) throw new Error(`Google token exchange failed: ${tokenRes.status} ${await tokenRes.text()}`);
  const token = (await tokenRes.json()) as { id_token?: string };
  if (!token.id_token) throw new Error("Google did not return id_token");

  const infoRes = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(token.id_token)}`);
  if (!infoRes.ok) throw new Error(`Google tokeninfo failed: ${infoRes.status} ${await infoRes.text()}`);
  const claims = (await infoRes.json()) as { sub: string; aud: string; nonce?: string; name?: string; picture?: string; email?: string; email_verified?: string | boolean; exp?: string };
  if (claims.aud !== c.clientId) throw new Error("Google id_token aud mismatch");
  if (claims.nonce !== nonce) throw new Error("Google id_token nonce mismatch");
  if (claims.exp && Number(claims.exp) * 1000 < Date.now()) throw new Error("Google id_token expired");
  return {
    userId: claims.sub,
    displayName: claims.name ?? "Google User",
    pictureUrl: claims.picture,
    email: claims.email?.toLowerCase(),
    emailVerified: claims.email_verified === true || claims.email_verified === "true",
  };
}
