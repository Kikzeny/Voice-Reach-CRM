/** Original MyARI educational content. No current market facts or paid data. */
export const SEASONAL_CAMPAIGNS = [
  ["January", "A practical annual housing plan", "Invite clients to identify one housing question for the year. Offer an optional planning conversation; do not infer they intend to move."],
  ["February", "Clarity before a property search", "Share an original budget and priorities checklist. Direct personalized lending questions to a licensed lender rather than assuming a commission or mortgage rate."],
  ["March", "A considered property refresh", "Offer a photography and privacy preparation checklist. Avoid claiming a seasonal surge in demand without a dated, authorized local report."],
  ["April", "Thoughtful ownership education", "Prepare a general maintenance question guide. Let owners select relevant topics and encourage qualified professional advice rather than diagnosing their homes."],
  ["May", "A calmer moving timeline", "Create an original moving checklist separating confirmed appointments from optional tasks. Ask which reminders the client actually wants."],
  ["June", "A useful midyear check-in", "Ask whether earlier housing priorities have changed. Offer a choice of resources or no further contact; do not manufacture a deadline."],
  ["July", "One question, clearly answered", "Publish an educational answer to an anonymized recurring question. Include a limitation and a useful next step, without disclosing client records."],
  ["August", "A plan that fits daily life", "Offer a flexible property wish-list exercise. Avoid assuming school, household composition or neighborhood preferences."],
  ["September", "A purposeful next quarter", "Invite opted-in clients to choose a useful update topic. Distinguish their stated timing from an agent's desired production target."],
  ["October", "Ownership questions worth revisiting", "Share an original checklist for reviewing property records and professional contacts. Link official sources for jurisdiction-specific requirements."],
  ["November", "Gratitude without an obligation", "Thank clients for a specific permitted relationship moment. Keep any review or referral invitation optional and separate from service commitments."],
  ["December", "A clear start for the year ahead", "Offer an optional priorities review and explain holiday availability accurately. Do not predict next year's prices, rates or inventory."],
] as const;
export type HolidayIdea = { name: string; date: string; idea: string; region: "US" };
function day(year:number,month:number,nth:number,weekday:number) { const first=new Date(Date.UTC(year,month,1)).getUTCDay();return 1+(weekday-first+7)%7+(nth-1)*7; }
function last(year:number,month:number,weekday:number) { const end=new Date(Date.UTC(year,month+1,0));return end.getUTCDate()-(end.getUTCDay()-weekday+7)%7; }
export function holidayIdeas(year:number):HolidayIdea[] {
  const iso=(m:number,d:number)=>`${year}-${String(m+1).padStart(2,"0")}-${String(d).padStart(2,"0")}`;
  return [
    {name:"New Year's Day",date:iso(0,1),idea:"Offer a voluntary priorities worksheet. Avoid claiming everyone should buy or sell this year."},
    {name:"Martin Luther King Jr. Day",date:iso(0,day(year,0,3,1)),idea:"Share a verified local service opportunity, with permission and an official link. Do not turn commemoration into a property sales pitch."},
    {name:"Valentine's Day",date:iso(1,14),idea:"Invite readers to name a practical home feature they appreciate, without assuming their relationship status."},
    {name:"Earth Day",date:iso(3,22),idea:"Offer questions to ask qualified professionals about efficiency improvements; do not promise savings or certifications."},
    {name:"Memorial Day",date:iso(4,last(year,4,1)),idea:"Use respectful commemorative wording and accurate office availability. Avoid promotional urgency tied to military remembrance."},
    {name:"Juneteenth",date:iso(5,19),idea:"Share an accurately sourced educational or community resource. Obtain review rather than using a cultural observance as a sales device."},
    {name:"Independence Day",date:iso(6,4),idea:"Provide a concise holiday-hours note or verified community-event link, without inventing local schedules."},
    {name:"Labor Day",date:iso(8,day(year,8,1,1)),idea:"Offer a flexible home-workspace checklist without assuming clients work remotely."},
    {name:"Veterans Day",date:iso(10,11),idea:"Use a respectful acknowledgment. Direct individual benefit or loan eligibility questions to qualified professionals."},
    {name:"Thanksgiving",date:iso(10,day(year,10,4,4)),idea:"Send an optional gratitude note with no implied obligation to refer, review or transact."},
    {name:"Christmas Day",date:iso(11,25),idea:"Use an inclusive seasonal greeting consistent with recipient preferences and state actual office availability."},
    {name:"Year-end reflection",date:iso(11,31),idea:"Invite a personal priorities review. Share only verified achievements and never forecast guaranteed market returns."},
  ].map(item=>({...item,region:"US"}));
}
