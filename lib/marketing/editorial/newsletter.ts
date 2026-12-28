import type { CampaignDefinition } from "@/lib/crm/types";
import { WEEKLY_NEWSLETTERS } from "./library";
/** No provider calls, saving, activation, recipients or generated brand claims. */
export function newsletterCampaign(id:string,uuid:()=>string):CampaignDefinition|null {
  const newsletter=id === "custom" ? {title:"Your own newsletter",subject:"Your newsletter subject",body:"Hello {{first_name}},\n\nWrite your newsletter here.\n\n{{agent_name}}\n{{agent_phone}}\n{{agent_email}}"} : WEEKLY_NEWSLETTERS.find(item=>item.id===id);
  if(!newsletter)return null;
  return {id:`newsletter-${uuid()}`,name:`Newsletter draft — ${newsletter.title}`,description:"Original MyARI educational newsletter. Review sender details, audience, consent and message before activation. This plain-text email uses existing sender merge fields; it does not embed a logo or HTML theme.",audience:"Selected contacts",durationDays:1,goals:[],stats:{reach:0,replies:0,responseRate:0},steps:[{id:uuid(),order:1,type:"email",title:newsletter.subject,description:newsletter.body,dayLabel:"Day 1",delayMinutes:0,timeLabel:"Review before scheduling",status:"draft"}]};
}
