// หน้าปลายทาง: ?next=/feed หรือเมื่อเปิดผ่าน liff.line.me/<id>/feed หรือ liff.line.me/<id>?next=/feed
// LINE จะย้าย path/query ไปไว้ใน ?liff.state=… ตอนเปิดครั้งแรก — อ่านทั้งสองแบบ รับเฉพาะ path ในเว็บเรา
export function nextFrom(search: string): string {
  const q = new URLSearchParams(search);
  let next = q.get("next");
  const state = q.get("liff.state");
  if (!next && state) {
    const [path, query = ""] = state.split("?");
    next = new URLSearchParams(query).get("next") ?? (path && path !== "/" && path !== "/liff" ? path : null);
  }
  return next && /^\/(?!\/)[\w\-./?=&%@]*$/.test(next) ? next : "/me";
}
