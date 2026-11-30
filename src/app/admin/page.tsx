import { redirect } from "next/navigation";

// /admin → แท็บแรกของเมนูแอดมิน (layout ตรวจสิทธิ์ก่อนแล้ว)
export default function AdminIndex() {
  redirect("/admin/approvals");
}
