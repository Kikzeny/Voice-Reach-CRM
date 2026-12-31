export const YEAR = 2027;
export const GOALS = [
  {id:"realty", label:"KikRealty", hint:"Closings, qualified leads, income and client experience"},
  {id:"mortgage", label:"KikMortgage", hint:"Personal planning only; approved channels and goals"},
  {id:"myari", label:"MyARI", hint:"Subscribers, recurring revenue, reliability and retention"},
  {id:"wellness", label:"Health & Wellness", hint:"Movement, energy, rest and personal wellness"},
  {id:"family", label:"Family & Relationships", hint:"Protected time, traditions and memories"},
  {id:"finances", label:"Financial Goals", hint:"Savings, reserves, income and generosity"},
  {id:"travel", label:"Travel & Experiences", hint:"Places, dates, budgets and experiences"},
  {id:"mission", label:"Mission & Giving", hint:"Service, prayer, outreach and generosity"},
  {id:"growth", label:"Personal Growth", hint:"Books, learning and joy"},
] as const;
export type GoalId = typeof GOALS[number]["id"];
export const HABITS = ["Prayer", "Movement", "Family time", "Gratitude"] as const;
export type Goal = {target:string; next:string; progress:number};
export type Annual = {word:string; vision:string; goals:Record<GoalId,Goal>; bible:number[]; wellness:{start:string; personalGoal:string}; quarter:string; month:string; week:string};
export type Daily = {priorities:{text:string;done:boolean}[]; habits:boolean[]; prayer:string; reflection:string; weight:string};
export type PlannerRecord = Annual | Daily;
const books: [string, number][] = [
 ["Genesis",50],["Exodus",40],["Leviticus",27],["Numbers",36],["Deuteronomy",34],["Joshua",24],["Judges",21],["Ruth",4],["1 Samuel",31],["2 Samuel",24],["1 Kings",22],["2 Kings",25],["1 Chronicles",29],["2 Chronicles",36],["Ezra",10],["Nehemiah",13],["Esther",10],["Job",42],["Psalms",150],["Proverbs",31],["Ecclesiastes",12],["Song of Songs",8],["Isaiah",66],["Jeremiah",52],["Lamentations",5],["Ezekiel",48],["Daniel",12],["Hosea",14],["Joel",3],["Amos",9],["Obadiah",1],["Jonah",4],["Micah",7],["Nahum",3],["Habakkuk",3],["Zephaniah",3],["Haggai",2],["Zechariah",14],["Malachi",4],["Matthew",28],["Mark",16],["Luke",24],["John",21],["Acts",28],["Romans",16],["1 Corinthians",16],["2 Corinthians",13],["Galatians",6],["Ephesians",6],["Philippians",4],["Colossians",4],["1 Thessalonians",5],["2 Thessalonians",3],["1 Timothy",6],["2 Timothy",4],["Titus",3],["Philemon",1],["Hebrews",13],["James",5],["1 Peter",5],["2 Peter",3],["1 John",5],["2 John",1],["3 John",1],["Jude",1],["Revelation",22],
];
const chapters = books.flatMap(([book, n]) => Array.from({length:n},(_,i)=>({book,chapter:i+1})));
export const BIBLE = Array.from({length:52},(_,i)=>{
  const start=Math.floor(i*chapters.length/52), end=Math.floor((i+1)*chapters.length/52);
  const a=chapters[start], b=chapters[end-1];
  return {week:i+1,count:end-start,range:a.book===b.book?`${a.book} ${a.chapter}–${b.chapter}`:`${a.book} ${a.chapter} – ${b.book} ${b.chapter}`};
});
export function validKey(key:unknown):key is string {
  if(key==="annual") return true;
  if(typeof key!=="string"||!/^2027-\d{2}-\d{2}$/.test(key)) return false;
  const d=new Date(key+"T00:00:00Z");return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===key;
}
export function plannerDate(now=new Date()){
 const parts=new Intl.DateTimeFormat("en-CA",{year:"numeric",month:"2-digit",day:"2-digit",timeZone:"America/New_York"}).formatToParts(now);
 const get=(type:string)=>parts.find(p=>p.type===type)?.value ?? "";
 const date=`${get("year")}-${get("month")}-${get("day")}`;
 return date<"2027-01-01"?"2027-01-01":date>"2027-12-31"?"2027-12-31":date;
}
export function weekFor(date:string){return Math.min(51,Math.max(0,Math.floor((Date.parse(date+"T00:00:00Z")-Date.UTC(2027,0,1))/604800000)));}
export function blankAnnual():Annual {return {word:"",vision:"",goals:Object.fromEntries(GOALS.map(g=>[g.id,{target:"",next:"",progress:0}])) as Annual["goals"],bible:Array(52).fill(0),wellness:{start:"",personalGoal:""},quarter:"",month:"",week:""};}
export function blankDaily():Daily {return {priorities:Array.from({length:3},()=>({text:"",done:false})),habits:Array(4).fill(false),prayer:"",reflection:"",weight:""};}
function exact(x:unknown, keys:readonly string[]): x is Record<string,unknown>{return !!x&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));}
const str=(v:unknown,max=1500):v is string=>typeof v==="string"&&v.length<=max;
const integer=(v:unknown,max:number):v is number=>typeof v==="number"&&Number.isInteger(v)&&v>=0&&v<=max;
export function validate(key:string,x:unknown):x is PlannerRecord{
 if(!validKey(key)) return false;
 if(key==="annual"){
  if(!exact(x,["word","vision","goals","bible","wellness","quarter","month","week"])||!str(x.word,80)||!str(x.vision)||!str(x.quarter)||!str(x.month)||!str(x.week))return false;
  if(!exact(x.goals,GOALS.map(g=>g.id)))return false;
  if(!Object.values(x.goals).every(v=>exact(v,["target","next","progress"])&&str(v.target)&&str(v.next)&&integer(v.progress,100)))return false;
  if(!Array.isArray(x.bible)||x.bible.length!==52||!x.bible.every((v,i)=>integer(v,BIBLE[i].count)))return false;
  return exact(x.wellness,["start","personalGoal"])&&str(x.wellness.start,40)&&str(x.wellness.personalGoal,80);
 }
 return exact(x,["priorities","habits","prayer","reflection","weight"])&&Array.isArray(x.priorities)&&x.priorities.length===3&&x.priorities.every(v=>exact(v,["text","done"])&&str(v.text,300)&&typeof v.done==="boolean")&&Array.isArray(x.habits)&&x.habits.length===4&&x.habits.every(v=>typeof v==="boolean")&&str(x.prayer)&&str(x.reflection)&&str(x.weight,40);
}
