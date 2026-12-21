import type { ResourceArticle } from "./resource-articles";

type Guide = Pick<ResourceArticle, "category" | "title" | "description" | "sections" | "productLinks" | "faq" | "citations" | "lang">;
const link = (href: string, anchor: string) => ({href, anchor});
const demo = link("/resources/real-estate-crm-demo", "Try the buyer follow-up demo");
const campaign = link("/resources/real-estate-campaign-studio", "Build a two-email campaign");
const pricing = link("/pricing", "Check current MyARI plans and limits");
import { acquisitionGuides } from "./acquisition-guides";
const guides = {
  ...acquisitionGuides,
  "real-estate-crm-demo": {
    category: "Product demo",
    title: "What does a real estate CRM do after a showing?",
    description: "A real estate CRM keeps each buyer’s feedback, stage and next task together. Walk through one showing in MyARI, from a contact note to a follow-up draft.",
    sections: [
      {h2:"Start with a buyer who likes the house but needs a shorter drive", paragraphs:[
        "In this example, Alex toured a three-bedroom home on Saturday. The kitchen worked, but the commute didn’t. Alex wants two alternatives near the station by Tuesday. Use a fictional practice contact and leave delivery off."
      ]},
      {h2:"How do I organize the contact?", bullets:[
        "Find Alex in Contacts before adding a new record. Check for an existing entry under the same email or phone.",
        "Save a dated note with the three-bedroom requirement, the station preference and the Tuesday promise. Keep the commute concern separate from a decision to pass.",
        "Check the pipeline stage against the last conversation. A showing alone doesn’t mean Alex is preparing an offer.",
        "Set a Tuesday task named “Compare two homes near the station for Alex.” Reopen the record and check that the note and next action agree."
      ]},
      {h2:"What should the follow-up say?", paragraphs:[
        "“Alex, I’m narrowing the list to three-bedroom homes near the station. Would you prefer a shorter walk or a larger kitchen if we have to choose?”",
        "If Alex answers today, update the task before another reminder goes out. If Alex asks for a pause, record it and stop the sequence. An overdue task is a prompt to review the relationship."
      ]}
    ],
    faq:[
      {q:"When should I move from a spreadsheet to a CRM?",a:"Try finding everyone you promised to call this week, the reason for each call and who owns it. If that requires reading multiple inboxes, a shared contact record and dated tasks can help."},
      {q:"Can I practice without sending a text?",a:"Yes. Use a practice record, a note and a task. Leave campaigns in draft. Self-service subscriber SMS provisioning is in testing. Live texting requires an approved sender, an eligible workspace and valid consent."}
    ],
    productLinks:[link("/features/lead-management","Explore contact management"),link("/features/calendar-and-tasks","See calendars and tasks"),campaign,link("/resources/seguimiento-inmobiliario-bilingue","Ver el ejemplo en español")]
  },
  "real-estate-campaign-studio": {
    category:"Campaigns & newsletters",
    title:"How do I automate follow-up after an open house?",
    description:"Group visitors by what they requested. Draft a day-one recap and a day-three question, then review replies and permissions before any scheduled follow-up.",
    sections:[
      {h2:"Build a practice sequence in MyARI Campaign Studio",bullets:[
        "Choose Create from scratch. Give the campaign a name you can find later, such as “Saturday open house · requested floor plan”.",
        "Use Add goal to describe the outcome for your team, such as “Learn whether a second visit would help.” Keep the goal out of the email copy.",
        "Add a day-one email. Subject — The floor plan you asked for. Body — “Thanks for visiting on Saturday. Here’s the floor plan. Would room measurements help you check the fit?” Verify the attachment before use.",
        "Add a day-three email. Subject — One more look? Body — “Would you like to revisit the property, or should I narrow the search to homes with a larger office?”",
        "Save the draft. Reopen it and check the day order, subject lines and version history. Leave the audience empty for practice."
      ]},
      {h2:"When should the next step change?",paragraphs:[
        "If a visitor books another tour, replace the general question with a preparation task. Check pending steps manually before relying on any automatic stop. Exclude opt-outs and anyone who did not agree to the intended communication."
      ]},
      {h2:"When does a newsletter fit?",paragraphs:[
        "Use a newsletter for readers who opted into recurring updates. For example, explain how to compare usable office space across floor plans. In Newsletter, open My Drafts, find the saved title and choose Continue editing. Check the preview before scheduling anything."
      ]}
    ],
    faq:[{q:"Does saving a campaign draft send it?",a:"Saving a new draft by itself does not enroll recipients. Check the plan, audience, channel availability and permissions separately before activation."}],
    productLinks:[link("/features/campaign-builder","Explore the campaign builder"),link("/features/automated-follow-up","How automated follow-up works"),demo,pricing]
  },
  "real-estate-ai-assistant": {
    category:"AI & agent productivity",
    title:"How can an AI assistant help a real estate agent?",
    description:"An AI assistant can turn rough showing notes into a draft and a list of open questions. Keep the original note nearby and verify each detail before using it.",
    sections:[
      {h2:"Try a showing recap with a fictional contact",paragraphs:[
        "Open a practice contact in MyARI and review the contact’s AI insights where enabled. Keep a draft note separate from the conversation. Check the selected contact each time you switch records.",
        "Example prompt for an enabled assistant — “The buyer liked the kitchen and asked about roof age. The seller has not supplied a date. Give me one fact, one unanswered question and a short follow-up draft. Do not assume an answer or send anything.”"
      ]},
      {h2:"What would a useful draft look like?",paragraphs:[
        "“I’m checking on the roof age and will share what I can verify. Would you like the available maintenance records as well?”",
        "This is an illustrative draft. Reject any version that invents a roof year, promises insurance eligibility or implies a document has arrived. Assign yourself a task to request the records, then update the contact when you have them."
      ]},
      {h2:"What should stay out of a prompt?",paragraphs:["Leave out identification numbers, financial documents, access codes and unrelated personal details. Use only the information needed for the draft. Review property facts, names and dates yourself."]}
    ],
    faq:[{q:"Is AI included in every MyARI workspace?",a:"Availability depends on the plan and workspace configuration. This exercise can also be done manually. Drafting a response does not authorize sending it."}],
    productLinks:[link("/features/ai-assistant","Explore the MyARI assistant"),link("/features/notes-and-strategy","Organize contact notes"),demo,pricing]
  },
  "seguimiento-inmobiliario-bilingue":{
    lang:"es",category:"Marketing bilingüe",
    title:"¿Cómo organizar el seguimiento inmobiliario en un CRM?",
    description:"Anota el idioma que prefiere cada cliente, lo que pidió y la fecha de tu próxima llamada. Usa un solo registro aunque conversen en inglés y en español.",
    sections:[
      {h2:"Después de visitar una vivienda",paragraphs:[
        "A Alex le gustó la cocina, pero le preocupa el tiempo de viaje. Quiere comparar dos casas de tres habitaciones cerca de la estación antes del martes. Pregunta en qué idioma prefiere recibir las opciones y por qué medio.",
        "En Contactos de MyARI, busca primero el registro de Alex. Guarda una nota con la fecha de la visita y crea una tarea para el martes. Antes de compartir las opciones, confirma la disponibilidad y revisa si Alex ya respondió."
      ]},
      {h2:"Qué registrar antes de preparar el seguimiento",bullets:[
        "Idioma preferido: español; solicitud: dos viviendas de tres habitaciones cerca de la estación. Ejemplo ficticio, no un contacto real.",
        "Permiso: confirma el canal y el propósito aceptados por Alex; no deduzcas permiso para marketing a partir de una visita.",
        "Próxima acción: tarea para el martes; prepara el borrador y revisa los datos, el permiso y las respuestas antes de enviarlo.",
        "Boletín: incluye a Alex solo si reúne los requisitos y aceptó recibir actualizaciones periódicas. Registra las respuestas por separado de los envíos."
      ]},
      {h2:"Dos versiones de una pregunta útil",paragraphs:[
        "Español — «Alex, estoy buscando casas de tres habitaciones cerca de la estación. Si tuvieras que elegir, ¿preferirías caminar menos o tener una cocina más grande?»",
        "English — “Alex, I’m looking for three-bedroom homes near the station. If you had to choose, would you prefer a shorter walk or a larger kitchen?”"
      ]},
      {h2:"Cómo preparar una campaña bilingüe",paragraphs:[
        "Guarda borradores separados con el idioma en el título. Compara las fechas, los precios y los enlaces en ambas versiones. Si alguien cambia de idioma, revisa la lista de destinatarios para evitar que reciba dos copias. Respeta las bajas en ambos idiomas."
      ]}
    ],
    faq:[{q:"¿MyARI traduce automáticamente estos mensajes?",a:"Estos ejemplos se redactaron en ambos idiomas. El flujo utiliza borradores revisados por el agente y no requiere traducción automática."},{q:"¿Puedo enviar un boletín a todos los visitantes?",a:"Pide permiso por separado para el boletín. Solicitar información sobre una casa no equivale a suscribirse a actualizaciones periódicas."}],
    productLinks:[link(demo.href,"Demostración en inglés"),link(campaign.href,"Configurar una campaña en inglés"),link("/pricing","Consultar planes y precios")]
  },
  "real-estate-closing-goals":{
    category:"Goals & productivity",
    title:"Real estate commission and income goal calculator",
    description:"Subtract earnings to date from your goal, divide the remaining gap by estimated net income per closing and round up. Compare two scenarios in MyARI Goals.",
    sections:[
      {h2:"Calculate the income from one closing",paragraphs:[
        "Use a hypothetical $350,000 sale, a 2.75% commission, a 25% brokerage share and $800 in transaction fees. The gross commission is $9,625. After the split and fees, the estimate is $6,418.75 before taxes and other expenses.",
        "For a $100,000 goal with nothing earned yet, 15 closings produce $96,281.25. You need 16 whole closings to reach the goal."
      ]},
      {h2:"Compare a second scenario in Goals",paragraphs:[
        "Choose Explore another planning scenario. Enter the assumptions above and choose Compare this scenario. Change only the hypothetical commission to 3%. That gives $7,075 per closing and 15 closings for the same target.",
        "These are examples for arithmetic practice. Compensation is negotiable. Use your own agreement and costs. Recheck the comparison if you change the target."
      ]},
      {h2:"Turn the goal into a weekly review",paragraphs:["Open your pipeline and count the closings already recorded. For each active opportunity, check for a next task and a realistic date. Keep projected income separate from earned income."]}
    ],
    faq:[{q:"What if I already earned $25,000?",a:"The remaining gap is $75,000. At $6,418.75 per closing, round 11.68 up to 12. Once earnings meet the goal, the remaining count is zero."}],
    productLinks:[link("/resources/real-estate-lead-conversion-calculator","Estimate the leads needed"),link("/features/pipeline-management","Review pipeline stages"),demo]
  },
  "myari-vs-follow-up-boss":{
    category:"CRM comparison",
    title:"MyARI vs Follow Up Boss for real estate agents",
    description:"Compare MyARI’s contact and task tools with Follow Up Boss Smart Lists and Action Plans. Check how team size and calling affect the monthly cost.",
    sections:[
      {h2:"What does a solo agent pay per month?",paragraphs:[
        "MyARI lists Standard CRM Starter at a $49 founding-member monthly rate for up to 1,000 contacts, with a calendar and tasks. Standard Growth lists $99 monthly for up to 5,000 contacts and includes campaigns and newsletters.",
        "Follow Up Boss lists Grow at $69 per user per month with Smart Lists, lead distribution and Action Plans. Optional calling adds $39 per user, bringing one Grow seat with that option to $108 before applicable taxes."
      ]},
      {h2:"Which workflow should you test?",paragraphs:[
        "For an agent who mainly needs to remember promises after showings, try finding a contact, reading the last note and assigning tomorrow’s task in MyARI Starter. For repeat email campaigns, evaluate Growth instead.",
        "If routing new leads among agents is central to your team, test the distribution rules in Follow Up Boss Grow. Build a Smart List for leads needing attention, then review the next Action Plan step. Ask each vendor how reassignment affects scheduled follow-up."
      ]},
      {h2:"Compare the same team size",paragraphs:["Two Grow seats without calling total $138 per month. Confirm seat allowances, imports, channel costs and required add-ons with both vendors before comparing that number to a MyARI plan. A plan price alone does not establish equivalent access."]}
    ],
    faq:[{q:"Are these annual prices?",a:"No. These are published monthly figures checked December 17, 2026. Annual discounts, promotional eligibility, usage charges and taxes can change the total."}],
    citations:[{label:"Follow Up Boss plans, features and calling options",href:"https://www.followupboss.com/pricing"}],
    productLinks:[link("/resources/real-estate-crm-cost-calculator","Compare CRM costs"),pricing,demo,campaign,link("/resources/myari-vs-gohighlevel","Compare MyARI with HighLevel")]
  },
  "myari-vs-gohighlevel":{
    category:"CRM comparison",
    title:"MyARI vs GoHighLevel for real estate follow-up",
    description:"MyARI organizes an agent’s contacts, tasks and campaigns. HighLevel offers workflow and campaign builders across sub-accounts. Compare the work you need to do.",
    sections:[
      {h2:"How do monthly prices compare?",paragraphs:[
        "MyARI Standard Starter lists a $49 monthly founding-member rate for up to 1,000 contacts with lead tracking and tasks. For campaigns and newsletter automation, Standard Growth lists $99 per month for up to 5,000 contacts.",
        "HighLevel (GoHighLevel) lists Starter at $97 per month with three sub-accounts, Workflow Builder, Campaign Builder and two-way email and SMS tools. Sub-accounts and individual contact limits measure different things."
      ]},
      {h2:"When does the distinction matter?",paragraphs:[
        "For one agent running a monthly market update, try saving a newsletter, finding it again and editing the next edition in MyARI. Check the steps to exclude anyone who opted out.",
        "For a marketing agency managing separate client businesses, test how HighLevel separates contacts and workflows across sub-accounts. Confirm who can access each client’s records before importing data."
      ]},
      {h2:"Run the same open-house exercise",bullets:[
        "Create a fictional visitor who asked for a floor plan. Draft a recap and a reminder two days later.",
        "Simulate a reply before the reminder. Check how to cancel the pending step and assign a call instead.",
        "Ask for a monthly estimate at your actual email volume, including any sender, registration, usage or AI fees. Keep delivery off during comparison."
      ]}
    ],
    faq:[{q:"Does the $2 difference cover the same services?",a:"No. The December 17, 2026 monthly list prices for MyARI Growth and HighLevel Starter cover different packages. Verify current eligibility, channel setup and usage costs before choosing."}],
    citations:[{label:"HighLevel pricing, included tools and sub-accounts",href:"https://www.gohighlevel.com/pricing"}],
    productLinks:[link("/resources/real-estate-crm-cost-calculator","Compare CRM costs"),pricing,campaign,link("/resources/myari-vs-follow-up-boss","Compare MyARI with Follow Up Boss")]
  }
} satisfies Record<string, Guide>;

export type GuideSlug = keyof typeof guides;

function article<K extends GuideSlug>(slug: K): ResourceArticle {
  const guide: Guide = guides[slug];
  return {
    slug, path: `/resources/${slug}`, publishedAt:slug in acquisitionGuides ? "2026-12-17" : "2026-12-15", updatedAt:slug === "seguimiento-inmobiliario-bilingue" ? "2026-12-21" : "2026-12-17", readTimeMinutes:slug === "seguimiento-inmobiliario-bilingue" ? 2 : 1,
    editorialNote:guide.lang === "es" ? "Ejemplo práctico con datos ficticios." :
      guide.citations ? "Published by MyARI. Monthly US prices checked December 17, 2026 against the linked vendor pages. Confirm current terms before purchase." :
      "Practice workflow with fictional data. Available tools depend on your plan and workspace.",
    citations:[], ...guide,
  };
}
export const WORKFLOW_GUIDES = Object.fromEntries(
  (Object.keys(guides) as GuideSlug[]).map(slug => [slug,article(slug)])
) as Record<GuideSlug, ResourceArticle>;
