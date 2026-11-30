import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Present } from "@/components/ops/present";
import { eventByPublicToken, presentPayload } from "@/services/ops-present";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ token: string }>; searchParams: Promise<{ auto?: string; replay?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const e = await eventByPublicToken((await params).token);
  return e ? { title: `เส้นทางและจุดบริการ · ${e.title}`, robots: { index: false } } : { title: "ไม่พบหน้า" };
}

// ลิงก์สาธารณะ (ฝังเว็บได้): เส้นทาง + จุดบริการนักวิ่งเท่านั้น ไม่มีชื่อทีมงาน
export default async function OpsPublicPresent({ params, searchParams }: Props) {
  const { token } = await params;
  const sp = await searchParams;
  const e = await eventByPublicToken(token);
  if (!e) notFound();
  const data = await presentPayload(e, true);
  return <Present data={JSON.parse(JSON.stringify(data))} initialAuto={sp.auto ? Number(sp.auto) || 10 : null} initialReplay={sp.replay ?? null} />;
}
