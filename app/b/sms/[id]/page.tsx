import { notFound } from "next/navigation";
import { publicProgram } from "@/lib/messaging/isv/subscriber";
import { ServiceOptIn } from "@/components/messaging/service-opt-in";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "SMS preferences",
  robots: { index: false, follow: false },
};
export default async function Program({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const program = await publicProgram((await params).id,true);
  if (!program) notFound();
  return <ServiceOptIn {...program} />;
}
