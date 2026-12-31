import { randomBytes } from "node:crypto";
import { annualGoalsConfig } from "@/lib/campaigns/annual-goals-config";
import { annualGoalsForAudience } from "@/lib/campaigns/annual-goals";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const resources: Record<string,string> = {
  buy:"https://www.kikrealty.com/buyers", sell:"https://www.kikrealty.com/seller-s-guide",
  valuation:"https://www.kikrealty.com/home-valuation", investment:"https://www.kikrealty.com/contact",
  rent_relocate:"https://www.kikrealty.com/neighborhoods",market_updates:"https://www.kikrealty.com/blog",
  commercial_space:"https://www.kikrealty.com/contact", commercial_sale:"https://www.kikrealty.com/contact",
  commercial_business:"https://www.kikrealty.com/contact", commercial_valuation:"https://www.kikrealty.com/contact",
  commercial_planning:"https://www.kikrealty.com/contact"
};

// Standalone document, intentionally no root layout, marketing pixels, external scripts or fonts.
// GET never verifies or mutates a recipient. The opaque link token stays in the URL fragment
// until local JS clears it; it is transmitted only in the explicit same-origin POST.
export function GET(request: Request) {
  const config=annualGoalsConfig();
  if (!config) return new Response("Unavailable",{status:404,headers:{"cache-control":"no-store","referrer-policy":"no-referrer"}});
  const audienceParameter = new URL(request.url).searchParams.get("audience");
  if (audienceParameter !== null && audienceParameter !== "residential" && audienceParameter !== "commercial") return new Response("Unavailable",{status:404,headers:{"cache-control":"no-store","referrer-policy":"no-referrer"}});
  const audience = audienceParameter === "commercial" ? "commercial" : "residential";
  if (audience === "commercial" && (!config.commercialCampaignId || !config.commercialFinanceEmail)) return new Response("Unavailable",{status:404,headers:{"cache-control":"no-store","referrer-policy":"no-referrer"}});
  const financing = audience === "commercial" ? `<article><strong>Explore financing / Explorar financiamiento</strong><p>Separate financing inquiry only. No information is transferred or saved by this form. / Consulta por separado; este formulario no guarda ni transfiere información.</p><a href="mailto:${config.commercialFinanceEmail}?subject=2027%20Financing%20inquiry" rel="noreferrer">Contact mortgage office / Contactar oficina hipotecaria</a></article>` : "";
  const nonce=randomBytes(18).toString("base64");
  const cards=annualGoalsForAudience(audience).map(g=>`<article><label><input type="checkbox" name="goals" value="${g.id}"><span><strong>${g.en}</strong><br><span lang="es">${g.es}</span></span></label><a href="${resources[g.id]}" target="_blank" rel="noopener noreferrer">Explore / Explorar ↗</a></article>`).join("");
  const script=`
  (()=>{const fragment=new URLSearchParams(location.hash.slice(1)); const raw=fragment.get("token")||"";
    const token=/^v1\\.[A-Za-z0-9_-]{1,1021}$/.test(raw)?raw:null;
    const goal=fragment.get("goal"); history.replaceState(null,"",location.pathname);
    const form=document.querySelector("form"), button=document.querySelector("button"), status=document.querySelector("#status");
    const checks=Array.from(form.querySelectorAll("input[name=goals]"));
    if(goal) checks.forEach(c=>{if(c.value===goal)c.checked=true;});
    let pending=false,saved=false;
    const refresh=()=>{button.disabled=!token||pending||saved||!checks.some(c=>c.checked);};
    if(!token) status.textContent="This invitation is unavailable. Please contact Kikzeny directly. / Esta invitación no está disponible. Comunícate directamente con Kikzeny.";
    checks.forEach(c=>c.addEventListener("change",refresh));refresh();
    form.addEventListener("submit",async e=>{e.preventDefault();if(!token||pending||saved)return;
      const goals=checks.filter(c=>c.checked).map(c=>c.value);if(!goals.length)return;
      pending=true;refresh();status.textContent="Saving… / Guardando…";
      try {const response=await fetch("/api/public/annual-goals",{method:"POST",headers:{"content-type":"application/json"},credentials:"omit",cache:"no-store",body:JSON.stringify({token,goals})});
        const data=await response.json();if(!response.ok||data.ok!==true)throw Error("unavailable");
        saved=true;checks.forEach(c=>c.disabled=true);status.textContent="Thank you! Your plans have been received. / ¡Gracias! Hemos recibido tus planes.";
      }catch{status.textContent="We could not save your plans. Please try again or contact Kikzeny directly. / No pudimos guardar tus planes. Inténtalo de nuevo o comunícate con Kikzeny.";}
      finally{pending=false;refresh();}
    });
  })();`;
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow,noarchive"><meta name="referrer" content="no-referrer"><title>KikRealty | Your 2027 plans</title><style>
  *{box-sizing:border-box}body{margin:0;background:#f7f0e2;color:#153b30;font:16px/1.5 Arial,sans-serif}main{max-width:760px;margin:28px auto;background:#fffcf5;border:1px solid #caae72;border-radius:18px;overflow:hidden}header{background:#073e31;color:#f7e6b5;padding:28px;text-align:center}header p{margin:6px 0}h1,h2{font-family:Georgia,serif;margin:4px 0;font-weight:normal}h1{font-size:clamp(30px,6vw,46px)}h2{font-size:27px}section{padding:24px}fieldset{border:0;padding:0;margin:16px 0;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}legend{font-weight:bold;margin-bottom:8px}article{border:1px solid #caae72;padding:14px;border-radius:10px;display:flex;flex-direction:column;justify-content:space-between;gap:10px}label{display:flex;gap:10px;align-items:flex-start;cursor:pointer;min-height:44px}input{accent-color:#073e31;width:20px;height:20px;flex:none}a{color:#135746;font-weight:bold}button{width:100%;min-height:48px;border:0;border-radius:9px;background:#073e31;color:white;font:bold 16px Arial;cursor:pointer}button:disabled{opacity:.45;cursor:not-allowed}a:focus-visible,button:focus-visible,input:focus-visible{outline:3px solid #b88a35;outline-offset:3px}nav{display:flex;flex-wrap:wrap;gap:12px;justify-content:center}nav a{padding:11px 14px;border:1px solid #caae72;border-radius:8px;text-decoration:none;min-height:44px}footer{padding:18px;text-align:center;background:#f0e5d1}#status{min-height:24px;font-weight:bold}@media(max-width:600px){main{margin:8px}section{padding:18px}fieldset{grid-template-columns:1fr}header{padding:24px 16px}}
  </style></head><body><main><header><p>KIKREALTY ✦ 2027</p><h1>New dreams. New possibilities.</h1><p lang="es">Nuevos sueños. Nuevas posibilidades.</p></header><section><h2>${audience === "commercial" ? "What’s next for your business? / ¿Qué sigue para tu negocio?" : "What are your goals? / ¿Cuáles son tus metas?"}</h2><p>Choose your goals, then share them with Kikzeny. / Elige tus metas y compártelas con Kikzeny.</p><form><fieldset><legend>Select one or more / Selecciona una o más</legend>${cards}</fieldset>${financing}<p>Sharing your plans does not change your marketing preferences. / Compartir tus planes no cambia tus preferencias de marketing.</p><button type="submit" disabled>Share my plans / Compartir mis planes</button><p id="status" role="status" aria-live="polite"></p></form><noscript><p>Contact Kikzeny directly to share your plans. / Comunícate directamente con Kikzeny.</p></noscript><hr><h2>Let's connect / Conversemos</h2><nav><a href="sms:+12153596910">Text me / Envíame un texto</a><a href="tel:+12153596910">Call / Llamar</a><a href="mailto:kikzenyc@gmail.com">Email / Correo</a><a href="https://www.kikrealty.com/contact" rel="noreferrer">Contact form / Formulario</a></nav></section><footer>Kikzeny Cartagena, MHA · REALTOR® · LPT Realty<br><a href="https://www.serviceandlovetogether.org/" rel="noreferrer">Learn about SALT Outreach / Conoce SALT Outreach</a></footer></main><script nonce="${nonce}">${script}</script></body></html>`,{headers:{"content-type":"text/html; charset=utf-8","cache-control":"no-store","referrer-policy":"no-referrer","x-robots-tag":"noindex, nofollow, noarchive","x-content-type-options":"nosniff","content-security-policy":`default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; connect-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'`}});
}
