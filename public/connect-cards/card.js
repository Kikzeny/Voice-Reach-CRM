import {themes,pilot,decodeCard,addDays,available,smsHref} from "./model.js";
const root=document.querySelector("#card"),isPilot=document.body.dataset.pilot==="true";
let config, open=new Set(), language;
const icons=["✧","♡","⌂","✦"];
const locale={
 en:{open:"Open surprise",close:"Close surprise",locked:"Opens",text:"Text me",call:"Call me",instruction:"A new surprise opens each day. Tap an available door.",from:"With warm wishes",dateNote:"Dates follow your local time.",pilotNote:"Doors open at midnight Eastern time.",unverified:"Sender-provided contact details. Verify independently before sharing personal information.",invalid:"This card could not be opened. Please ask the sender for a fresh link.",door:"Surprise",website:"Visit KikRealty.com",all:"All four surprises are now available.",progress:"available"},
 es:{open:"Abre la sorpresa",close:"Cierra la sorpresa",locked:"Abre el",text:"Envíame un mensaje",call:"Llámame",instruction:"Cada día se abre una nueva sorpresa. Toca una puerta disponible.",from:"Con cariño",dateNote:"Las fechas siguen tu hora local.",pilotNote:"Las puertas abren a medianoche, hora del Este.",unverified:"Datos de contacto proporcionados por el remitente. Verifícalos antes de compartir información personal.",invalid:"No se pudo abrir la tarjeta. Pide un enlace nuevo.",door:"Sorpresa",website:"Visita KikRealty.com",all:"Las cuatro sorpresas están disponibles.",progress:"disponibles"},
};
function el(tag,cls,text){const node=document.createElement(tag);if(cls)node.className=cls;if(text!==undefined)node.textContent=text;return node;}
function link(label,href,cls){const a=el("a",cls,label);a.href=href;return a;}
function dateLabel(d){return new Intl.DateTimeFormat(language==="es"?"es-US":"en-US",{month:"short",day:"numeric",timeZone:"UTC"}).format(new Date(d+"T12:00:00Z"));}
function load(){
  config=isPilot?pilot:decodeCard(location.hash);open=new Set();language=config?.language??"en";render();
}
function render(){
  root.replaceChildren();
  if(!config){root.append(el("p","unavailable",locale.en.invalid));return;}
  document.documentElement.lang=language;
  document.body.dataset.palette=config.palette;
  const t=locale[language], content=themes[config.occasion][language], words=content[2];
  const today=new Date();
  const availableCount=Array.from({length:4},(_,i)=>available(addDays(config.start,i),today,isPilot)).filter(Boolean).length;
  const top=el("header","hero");
  const tools=el("div","topline"); tools.append(el("span","brand",config.business));
  const toggle=el("button","language",language==="en"?"ES":"EN");
  toggle.type="button";toggle.setAttribute("aria-label",language==="en"?"Leer en español":"Read in English");
  toggle.onclick=()=>{language=language==="en"?"es":"en";render();root.querySelector(".language")?.focus();};
  tools.append(toggle);top.append(tools);
  top.append(el("div","star","✧"));
  top.append(el("h1","",isPilot?(language==="en"?"Cheers to":"¡Brindemos por"):""+content[0]));
  if(isPilot)top.append(el("div","year","2027"));
  top.append(el("p","intro",isPilot?(language==="en"?"A new year. New possibilities. A place to call home.":"Un nuevo año. Nuevas posibilidades. Un lugar al que llamar hogar."):content[1]));
  top.append(el("div","rule"));
  top.append(el("p","instruction",t.instruction));
  const progress=el("div","progress");progress.setAttribute("role","status");progress.textContent=availableCount===4?t.all:`${availableCount}/4 ${t.progress}`;top.append(progress);
  root.append(top);
  const doors=el("section","doors");doors.setAttribute("aria-label",language==="en"?"Daily surprises":"Sorpresas diarias");
  for(let i=0;i<4;i++){
    const date=addDays(config.start,i),unlocked=available(date,today,isPilot),expanded=unlocked&&open.has(i);
    const tile=el("article","tile"+(expanded?" revealed":""));const button=el("button","door");button.type="button";button.disabled=!unlocked;button.setAttribute("aria-expanded",String(expanded));button.dataset.door=String(i);
    button.append(el("span","date",dateLabel(date)),el("span","door-icon",unlocked?icons[i]:"◇"),el("strong","door-label",expanded?words[i*2]:(unlocked?t.open:`${t.locked} ${dateLabel(date)}`)));
    button.setAttribute("aria-label",`${t.door} ${i+1}: ${unlocked?(expanded?t.close:t.open):t.locked} ${dateLabel(date)}`);
    button.onclick=()=>{if(!available(date,new Date(),isPilot))return;open.has(i)?open.delete(i):open.add(i);render();root.querySelector(`[data-door="${i}"]`)?.focus();};
    tile.append(button);
    if(expanded){
      const detail=el("div","detail");detail.append(el("p","",words[i*2+1]),link(t.text,smsHref(config.phone),"inline-cta"));tile.append(detail);
    }
    doors.append(tile);
  }
  root.append(doors,el("p","date-note",isPilot?t.pilotNote:t.dateNote));
  const footer=el("footer","signature");
  footer.append(el("div","monogram",config.name.split(/\s+/).slice(0,2).map(v=>Array.from(v)[0]).join("").toUpperCase()),el("p","wish",t.from),el("h2","",config.name));
  if(isPilot)footer.append(el("p","role",language==="en"?"Central Florida REALTOR® · LPT Realty":"REALTOR® en Florida Central · LPT Realty"));
  else footer.append(el("p","role",config.business));
  const actions=el("div","actions");actions.append(link(t.text,smsHref(config.phone),"cta"),link(t.call,"tel:"+config.phone,"secondary"));footer.append(actions,el("p","phone",config.phone));
  if(isPilot)footer.append(link(t.website,"https://www.kikrealty.com","website"));
  else footer.append(el("p","notice",t.unverified));
  root.append(footer);
}
window.addEventListener("hashchange",load);
document.addEventListener("visibilitychange",()=>{if(!document.hidden)render();});
load();
let currentDay = new Date().toLocaleDateString("en-CA",isPilot?{timeZone:"America/New_York"}:{});
setInterval(()=>{const d=new Date().toLocaleDateString("en-CA",isPilot?{timeZone:"America/New_York"}:{});if(currentDay!==d){currentDay=d;render();}},60000);
