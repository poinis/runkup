import { handler, ok } from "@/lib/api";
import { revokeSession, SESSION_COOKIE, tokenFromRequest } from "@/services/sessions";

export const POST = handler(async (req) => {
  const token = await tokenFromRequest(req);
  if (token) await revokeSession(token);
  const res = ok({ loggedOut: true });
  res.cookies.set({ name: SESSION_COOKIE, value: "", path: "/", maxAge: 0 });
  return res;
});
