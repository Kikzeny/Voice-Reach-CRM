// Public, dependency-free card data. A shared link is not an authenticated identity.
export const themes = {
  newyear: { en: ["A bright new chapter","A little celebration for every new day.",["A wish for you","May the coming year bring your family peace, laughter and beautiful memories.","Thank you","Thank you for letting me be part of your community. Your trust means so much.","New possibilities","If a move is on your mind, let's talk about your hopes for the next chapter.","Here's to you","May the new year bring wonderful moments at home. Happy New Year!"]], es: ["Un nuevo capítulo","Un pequeño motivo para celebrar cada día.",["Un deseo para ti","Que el próximo año traiga paz, alegría y recuerdos hermosos a tu familia.","Gracias","Gracias por permitirme ser parte de tu comunidad. Valoro mucho tu confianza.","Nuevas posibilidades","Si estás pensando en mudarte, conversemos sobre tus sueños para esta nueva etapa.","¡Por ti!","Que el futuro traiga momentos maravillosos en casa. ¡Feliz Año Nuevo!"]] },
  birthday: { en: ["A celebration of you","Four little reasons to smile.",["A birthday wish","Wishing you a day full of people and moments you love.","Make a memory","Take a little time for the things that make you happiest.","Your next chapter","Here's to new adventures, beautiful places and big dreams.","Celebrate you","Happy birthday! May this year be your favorite yet."]], es: ["Una celebración para ti","Cuatro pequeñas razones para sonreír.",["Un deseo especial","Que disfrutes un día lleno de personas y momentos que amas.","Crea un recuerdo","Dedica un poco de tiempo a lo que te hace feliz.","Tu próxima etapa","Por nuevas aventuras, lugares hermosos y grandes sueños.","¡Celebra tu día!","¡Feliz cumpleaños! Que este sea tu mejor año."]] },
  anniversary: { en: ["Home sweet home","Celebrating the memories you've made.",["Your very own space","Here's to the little moments that make a house a home.","A year of memories","Every room has a story. I hope yours are full of joy.","More room to dream","When your home goals change, I'm always happy to help.","Happy home anniversary","Wishing you many more wonderful years and memories at home."]], es: ["Dulce hogar","Celebrando los recuerdos que has creado.",["Tu propio espacio","Por los pequeños momentos que convierten una casa en un hogar.","Un año de recuerdos","Cada habitación tiene una historia. Espero que las tuyas estén llenas de alegría.","Espacio para soñar","Cuando cambien tus metas de vivienda, con gusto te ayudaré.","¡Feliz aniversario de hogar!","Que disfrutes muchos años y recuerdos maravillosos en casa."]] },
  gratitude: { en: ["A little gratitude","Small moments, big appreciation.",["Thank you","I appreciate the trust you've placed in me.","Make yourself at home","May your home be filled with warmth and good company.","Here for you","If you ever have a real estate question, I'm happy to help.","With appreciation","Wishing your family a season filled with joy."]], es: ["Un poco de gratitud","Pequeños momentos, un gran agradecimiento.",["Gracias","Aprecio mucho la confianza que has depositado en mí.","Como en casa","Que tu hogar esté lleno de calidez y buena compañía.","Aquí para ti","Si tienes preguntas sobre bienes raíces, con gusto te ayudaré.","Con gratitud","Le deseo a tu familia una temporada llena de alegría."]] },
  valentine: { en: ["Love where you live","A little reminder to celebrate what you love.",["Little joys","May today bring a moment of kindness and joy.","Cozy corners","Enjoy the spaces where you feel most at home.","Share the love","Let someone special know how much they mean to you.","Happy Valentine's Day","Wishing you love, laughter and a happy home."]], es: ["Ama donde vives","Un recordatorio para celebrar lo que amas.",["Pequeñas alegrías","Que hoy encuentres un momento de cariño y alegría.","Rincones acogedores","Disfruta los espacios donde te sientes en casa.","Comparte el amor","Dile a alguien especial cuánto significa para ti.","¡Feliz San Valentín!","Te deseo amor, risas y un hogar feliz."]] },
  holiday: { en: ["The warmth of the season","A little joy for every door.",["A peaceful moment","May your home be a place of peace and comfort.","Gather together","Here's to time with the people who make you smile.","Giving thanks","I'm grateful for the opportunity to serve my community.","Happy holidays","Wishing you and yours a beautiful holiday season."]], es: ["La calidez de las fiestas","Un poco de alegría detrás de cada puerta.",["Un momento de paz","Que tu hogar sea un lugar de paz y comodidad.","Juntos","Por el tiempo con las personas que te hacen sonreír.","Con gratitud","Agradezco la oportunidad de servir a mi comunidad.","¡Felices fiestas!","Te deseo a ti y a los tuyos unas hermosas fiestas."]] },
};
export const themeNames = { newyear:"New Year",birthday:"Birthday",anniversary:"Home anniversary",gratitude:"Client appreciation",valentine:"Valentine's Day",holiday:"Holiday countdown" };
export const palettes = ["evergreen","champagne","midnight"];
export const pilot = Object.freeze({ name:"Kikzeny Cartagena", business:"KikRealty · LPT Realty", phone:"+12153596910", occasion:"newyear", language:"en", palette:"evergreen", start:"2026-12-29" });
const isDate = (s) => typeof s === "string" && /^20\d\d-\d\d-\d\d$/.test(s) && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0,10) === s;
const clean = (s, n) => typeof s === "string" && s.trim().length > 0 && s.trim().length <= n && !/[\u0000-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069]/u.test(s) && !/https?:\/\/|[<>]/i.test(s) ? s.trim() : null;
export function normalizeCard(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const name = clean(value.name, 60), business = clean(value.business, 80);
  const phone = typeof value.phone === "string" ? value.phone.replace(/[() .-]/g, "") : "";
  if (!name || !business || !/^\+[1-9]\d{7,14}$/.test(phone) || typeof value.occasion !== "string" || !Object.hasOwn(themes,value.occasion) || !["en","es"].includes(value.language) || !palettes.includes(value.palette) || !isDate(value.start)) return null;
  return {name,business,phone,occasion:value.occasion,language:value.language,palette:value.palette,start:value.start};
}
export function encodeCard(value) {
  const c=normalizeCard(value); if(!c) return null;
  return "#v1." + encodeURIComponent(JSON.stringify([c.name,c.business,c.phone,c.occasion,c.language,c.palette,c.start]));
}
export function decodeCard(fragment) {
  if (typeof fragment !== "string" || !fragment.startsWith("#v1.") || fragment.length > 2500) return null;
  try {
    const a=JSON.parse(decodeURIComponent(fragment.slice(4)));
    if (!Array.isArray(a) || a.length!==7 || a.some(v=>typeof v!=="string")) return null;
    return normalizeCard({name:a[0],business:a[1],phone:a[2],occasion:a[3],language:a[4],palette:a[5],start:a[6]});
  } catch {return null;}
}
export function addDays(date, days) {const d=new Date(date+"T12:00:00Z");d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10);}
export function dayKey(now=new Date(), eastern=false) {
  const fmt=new Intl.DateTimeFormat("en-CA",{year:"numeric",month:"2-digit",day:"2-digit",...(eastern?{timeZone:"America/New_York"}:{})});
  const parts=Object.fromEntries(fmt.formatToParts(now).map(p=>[p.type,p.value]));
  return parts.year+"-"+parts.month+"-"+parts.day;
}
export function available(date, now=new Date(), eastern=false) {return date<=dayKey(now,eastern);}
export function smsHref(phone) {return /^\+[1-9]\d{7,14}$/.test(phone) ? "sms:"+phone : null;}
