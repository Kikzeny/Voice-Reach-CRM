import { offers } from "./agent-tools";
const link = (slug: string, anchor: string) => ({
  href: "/resources/" + slug,
  anchor,
});
const costs = link("real-estate-crm-cost-calculator", "Compare CRM costs");
const goals = link(
  "real-estate-closing-goals",
  "Estimate commission and required closings",
);
const demo = link("real-estate-crm-demo", "Practice a showing follow-up");
const leads = link(
  "real-estate-lead-conversion-calculator",
  "Calculate the leads you need",
);
const visit = link("open-house-follow-up", "Plan your open house follow-up");
const email = link(
  "real-estate-campaign-studio",
  "Practice a two-email campaign",
);
const news = link("real-estate-newsletter", "Build a newsletter outline");
const plans = { href: "/pricing", anchor: "Compare MyARI plans and limits" };
function guide(
  category: string,
  title: string,
  description: string,
  heading: string,
  steps: string[],
  example: string,
  q: string,
  a: string,
  ...links: (typeof plans)[]
) {
  return {
    category,
    title,
    description,
    sections: [
      { h2: heading, bullets: steps },
      { h2: "Worked example", paragraphs: [example] },
    ],
    faq: [{ q, a }],
    productLinks: [...links, plans],
  };
}
export const acquisitionGuides = {
  "real-estate-crm-cost-calculator": {
    category: "Buying guide",
    title: "Affordable real estate CRM cost calculator",
    description:
      "Compare the cost of one agent using MyARI, Wise Agent, Realvolve and other CRMs. Multiply the monthly rate by months of use and add setup and usage costs.",
    sections: [
      {
        h2: "Which real estate CRMs list a base price below $100 a month?",
        paragraphs: [
          "MyARI Standard Starter lists a $49 monthly founding-member rate. Wise Agent also lists $49 a month. Compare a task you repeat every week, such as finding a missed buyer call, before choosing on price. A $79 monthly rate with $199 setup costs $1,147 over twelve months before extras.",
        ],
      },
      ...offers.map((o) => ({
        h2: o.name + " · $" + o.monthly + "/month",
        paragraphs: [o.fit],
      })),
      {
        h2: "What if I need a free plan or a custom quote?",
        paragraphs: [
          "HubSpot’s free CRM lists up to two users and 1,000 contacts. Try it for a general contact database and test any real estate workflows separately. Lofty offers IDX website options and requests a pricing inquiry. Ask for a written quote covering setup, minimum term, renewal, data export and cancellation before comparing it with a monthly plan.",
        ],
      },
    ],
    faq: [
      {
        q: "Does the calculator include a contract commitment?",
        a: "It models a period of use. A monthly rate may require a longer contract. Confirm minimum spend, taxes and optional services directly with each vendor.",
      },
    ],
    citations: [
      ...offers.slice(1).map((o) => ({ href: o.url, label: o.name })),
      { href: "https://www.hubspot.com/products/crm", label: "HubSpot CRM" },
      { href: "https://lofty.com/pricing", label: "Lofty pricing" },
    ],
    productLinks: [
      plans,
      link(
        "myari-vs-follow-up-boss",
        "Compare lead routing with Follow Up Boss",
      ),
      link("myari-vs-gohighlevel", "Compare workflows with HighLevel"),
      demo,
    ],
  },
  "real-estate-lead-conversion-calculator": guide(
    "Free calculator",
    "Real estate lead conversion calculator",
    "At a 2% lead-to-close rate, ten transactions take about 500 leads. Divide the number of closings you want by your own conversion rate as a decimal.",
    "How to measure a realistic rate",
    [
      "Pick a group of leads acquired in the same period from one source. Allow enough time for deals to close.",
      "Remove duplicates and count each converted lead once. Divide converted leads by unique leads and multiply by 100.",
      "Compare sources separately. A referral and a new sign-in may have very different timelines.",
    ],
    "Four closed buyers from 200 unique inquiries gives 2%. For the next ten deals, compare 500 leads at 2% with 400 at 2.5%. Review overdue tasks before spending more on inquiries.",
    "What if I have no closings yet?",
    "An observed rate of zero cannot predict a finite target. Model a range and label it as hypothetical until you have enough history.",
    goals,
    visit,
  ),
  "open-house-follow-up": guide(
    "Free checklist",
    "What should a Realtor do after an open house?",
    "Match each visitor with their request, confirm which channel they agreed to use and set a dated task. Use this open house checklist to plan follow-up without sending messages.",
    "Organize open house leads before the next showing",
    [
      "Separate a request for a floor plan from permission for recurring marketing. Keep the event and date on the record.",
      "Group visitors by next action, such as a tour request, a document question or no further contact.",
      "Review replies before every reminder. Stop for a pause request or opt-out and retain the restriction.",
    ],
    "Jordan requested a floor plan by email. Write “Jordan, here’s the layout you asked for. Would room measurements help?” Check the attachment and address. If there is no permission for more, close the task.",
    "How often should I follow up?",
    "Use the agreed date first. The calendar above is a review schedule. Skip outreach without permission or a useful next step.",
    demo,
    leads,
    link(
      "how-many-times-follow-up-real-estate-lead",
      "Choose a follow-up frequency",
    ),
  ),
  "real-estate-newsletter": guide(
    "Email marketing",
    "Real estate newsletter software and campaign calendar",
    "Start a real estate newsletter with one dated local fact, one practical tip and one next step. Use MyARI Newsletter to prepare an edition and preview the draft.",
    "What should I include in a monthly newsletter?",
    [
      "Use a specific subject such as “March condo checklist for first-time buyers.” Identify the market and date for any figures.",
      "Give one useful action. Ask readers to compare the monthly dues and the latest association budget.",
      "Check links and the reply address in preview. Keep unsubscribed contacts excluded and review delivery eligibility separately.",
    ],
    "For a buyer edition, open with “What does the monthly fee cover?” Link to the association documents you can share, explain one expense and invite readers to request a comparison sheet.",
    "Newsletter or email campaign?",
    "Use a newsletter for a recurring update. Choose a short campaign for a specific request, with an explicit point to stop after a reply.",
    email,
    link("real-estate-campaign-calendar", "Plan a campaign calendar"),
    link("seguimiento-inmobiliario-bilingue", "Practice bilingual marketing"),
  ),
  "real-estate-campaign-calendar": guide(
    "Free planner",
    "Real estate email campaign calendar planner",
    "Choose a start date and work backwards from the action you want. Plan a short series of email drafts with a separate review for replies, permissions and opt-outs.",
    "How to reactivate older leads",
    [
      "Check the last request and remove suppressed contacts from the audience. Age alone never establishes permission.",
      "Write a useful answer to the last question. Keep one next step per email.",
      "Choose who will review replies and end the sequence when a conversation begins.",
    ],
    "For buyers who requested condo updates, draft “Would a side-by-side fee comparison help?” If the buyer requests a call, replace the remaining draft with a call task for the agreed date.",
    "Will these dates send emails?",
    "No. They are planning dates only. Review the audience, current permissions and local time before any delivery.",
    email,
    news,
    link("how-to-reactivate-old-real-estate-leads", "Review older leads"),
  ),
  "solo-real-estate-crm": guide(
    "Solo agent",
    "How to choose a CRM for a solo real estate agent",
    "Choose a CRM that shows whom to call next and why. Test MyARI Standard Starter with one buyer, one task and one promise before migrating your database.",
    "When should I leave a spreadsheet?",
    [
      "Pick three recent inquiries and time how long it takes to find each last conversation and next date.",
      "Try the same exercise with contact notes and dated tasks. Check whether a missed call stays visible tomorrow.",
      "If a spreadsheet still works, keep it until duplicate records or missed promises justify a move.",
    ],
    "At 9 a.m., review today's tasks. A buyer asked about a garage. Read the last note, verify dimensions and mark the task complete only after the question is resolved.",
    "Which MyARI plan should I compare first?",
    "Standard Starter covers one user and up to 1,000 contacts. Compare Growth for newsletter and campaign automation.",
    costs,
    link("real-estate-crm-vs-spreadsheet", "Compare a CRM with spreadsheets"),
    demo,
  ),
  "new-agent-crm": guide(
    "Getting started",
    "CRM for new real estate agents: organize your first contacts",
    "Start with five practice contacts. Use one reliable identifier, a lead source and a next action for each before importing a larger CSV into MyARI.",
    "How to organize a real estate database",
    [
      "Keep an untouched backup. Separate first name, last name, phone and email into columns. Preserve phone numbers as text.",
      "Check duplicates against existing records. Preserve the most restrictive communication preferences for review.",
      "Test a small import. Reopen a record, check the mapped fields and add a dated task before scaling up.",
    ],
    "Two rows show Sam at the same email, one from a referral and one from an event. Verify identity before merging. Preserve both sources in a note and keep the opt-out if either record has one.",
    "Does importing an address mean I can email it?",
    "No. Importing a record establishes no permission. Review the source and applicable restrictions before outreach.",
    visit,
    link("solo-real-estate-crm", "Test a daily solo workflow"),
    costs,
  ),
  "small-team-real-estate-crm": guide(
    "Team workflow",
    "CRM for small real estate teams: prevent duplicate follow-up",
    "Give each inquiry one responsible person, one due date and a backup. Compare MyARI Standard Pro for three users and check how access works before moving shared records.",
    "Test the handoff between agents",
    [
      "Use a fictional inquiry and separate authorized accounts. Verify which details each person can see.",
      "Record the promised action and deadline. Have the backup confirm ownership before changing the responsible agent.",
      "Review overdue work together. If two people would contact the buyer, stop and resolve ownership first.",
    ],
    "An agent has a 2 p.m. tour while a buyer expects an answer by 3 p.m. The backup confirms the handoff at noon and logs the outcome in the agreed record. The original agent checks that outcome before calling.",
    "Do we need automatic routing?",
    "For frequent simultaneous leads, test assignment rules with a vendor before committing. This manual exercise does not assume automatic distribution or shared visibility.",
    link("myari-vs-follow-up-boss", "Evaluate lead distribution"),
    costs,
    demo,
  ),
};
