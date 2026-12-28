import workflows from "./workflows.json";
import weeks from "./weeks.json";
import { holidayIdeas, SEASONAL_CAMPAIGNS } from "./calendar";
/** These are original educational prompts, not news, verified statistics or legal advice. */
export const DAILY_TIPS=workflows.slice(0,73).flatMap((workflow,i)=>workflow.steps.map((body,j)=>({id:`tip-${i+1}-${j+1}`,title:workflow.title,body,category:"Evergreen education" as const})));
const socialFormats=[
  ["A useful question", "Create a short question-and-answer post", "Invite readers to name the part they would like explained; do not request private financial details publicly."],
  ["A practical checklist", "Create a three-point educational carousel", "Use the workflow's actual steps and label any invented illustration as synthetic."],
  ["A clearer distinction", "Draft a short misconception-versus-explanation post", "Avoid a sweeping claim; distinguish general education from professional advice and name what requires verification."],
  ["Behind the process", "Outline a captioned sixty-second explanation", "Use original or licensed visuals and no client documents, identifying information or assumed outcomes."],
  ["A thoughtful next step", "Draft a discussion prompt with one optional next action", "Keep the invitation relevant and voluntary. Do not imply urgency, approval or a guaranteed result."],
] as const;
export const SOCIAL_IDEAS=workflows.slice(0,73).flatMap((workflow,i)=>socialFormats.map((format,j)=>({id:`social-${i+1}-${j+1}`,title:`${workflow.title}: ${format[0]}`,body:`${format[1]} about ${workflow.title.toLowerCase()}. Focus on: ${workflow.steps[j]} ${format[2]}`,category:"Evergreen social idea" as const})));
export const WEEKLY_NEWSLETTERS=weeks.map((week,i)=>({id:`weekly-${String(i+1).padStart(2,"0")}`,title:week.title,subject:week.title,body:`Hello {{first_name}},\n\n${week.intro}\n\nThree questions worth discussing:\n${week.questions.map(q=>`• ${q.trim()}`).join("\n")}\n\nIf this topic is relevant to your plans, reply with the question you would like to explore. We can identify the information and qualified professionals needed for your situation; there is no obligation to take another step.\n\nThis is general education, not property-specific legal, tax, insurance or financing advice. No current market forecast is implied.\n\n{{agent_name}}\n[Brokerage]\n{{agent_phone}}\n{{agent_email}}`,category:"Evergreen newsletter draft" as const}));
export const CONVERSION_STRATEGIES=weeks.map((w,i)=>({id:`conversion-${i+1}`,title:w.title,body:w.conversion}));
export const PAST_CLIENT_IDEAS=weeks.map((w,i)=>({id:`engagement-${i+1}`,title:w.title,body:w.engagement}));
export const PRODUCTIVITY_IDEAS=weeks.map((w,i)=>({id:`productivity-${i+1}`,title:w.title,body:w.productivity}));
export const EDUCATION_TOPICS=workflows.slice(0,52).map((w,i)=>({id:`education-${i+1}`,title:w.title,outline:w.steps}));
function calendarParts(date:Date,timeZone:string) {
  if(!Number.isFinite(date.getTime()))throw Error("Choose a valid date");
  const parts=new Intl.DateTimeFormat("en-US",{timeZone,year:"numeric",month:"numeric",day:"numeric"}).formatToParts(date);
  const read=(type:string)=>Number(parts.find(p=>p.type===type)?.value);
  return {year:read("year"),month:read("month"),day:read("day")};
}
export function editorialEdition(date=new Date(),timeZone="America/New_York") {
  const {year,month,day}=calendarParts(date,timeZone),utc=Date.UTC(year,month-1,day),first=Date.UTC(year,0,1);
  const leap=new Date(Date.UTC(year,1,29)).getUTCMonth()===1;
  const ordinal=Math.floor((utc-first)/86400000)-(leap&&month>2?1:0);
  const dailyIndex=ordinal%365;
  // Monday-based, year-stable 52-edition cycle; a 53rd partial week repeats edition 52.
  const firstMondayOffset=(new Date(first).getUTCDay()+6)%7;
  const weekIndex=Math.min(51,Math.floor((Math.floor((utc-first)/86400000)+firstMondayOffset)/7));
  const dateKey=`${year}-${String(month).padStart(2,"0")}-${String(day).padStart(2,"0")}`;
  return {date:dateKey,timeZone,kind:"Evergreen education" as const,tip:DAILY_TIPS[dailyIndex],social:SOCIAL_IDEAS[dailyIndex],newsletter:WEEKLY_NEWSLETTERS[weekIndex],conversion:CONVERSION_STRATEGIES[weekIndex],pastClient:PAST_CLIENT_IDEAS[weekIndex],productivity:PRODUCTIVITY_IDEAS[weekIndex],seasonal:SEASONAL_CAMPAIGNS[month-1],holidayIdeas:holidayIdeas(year).filter(h=>h.date>=dateKey&&Date.parse(h.date)-utc<=7*86400000)};
}
