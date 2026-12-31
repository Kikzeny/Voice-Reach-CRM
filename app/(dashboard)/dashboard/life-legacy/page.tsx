import { notFound } from "next/navigation";
import { plannerOwner } from "@/lib/life-legacy/access";
import { LifeLegacy } from "@/components/life-legacy/planner";
export const dynamic="force-dynamic";
export default async function LifeLegacyPage(){
 if(!(await plannerOwner()))notFound();
 return <LifeLegacy/>;
}
