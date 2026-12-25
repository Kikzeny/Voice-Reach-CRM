import { requireUserId } from "@/lib/auth";
import { RealtorPractice } from "@/components/leads/realtor-practice";
export default async function RealtorLeadsPage() {
  const owner = await requireUserId();
  return <RealtorPractice key={owner}/>;
}
