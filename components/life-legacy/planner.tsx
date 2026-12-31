"use client";
import { useEffect,useRef,useState } from "react";
import { useUser } from "@clerk/nextjs";
import { BIBLE,GOALS,HABITS,plannerDate,weekFor,validate,type Annual,type Daily,type PlannerRecord,type GoalId } from "@/lib/life-legacy/model";
import "./planner.css";

type Loaded<T>={data:T;version:number;snapshot:string};
function useRecord<T extends PlannerRecord>(owner:string,key:string){
 const [loaded,setLoaded]=useState<Loaded<T>|null>(null),[error,setError]=useState(""),[saving,setSaving]=useState(false);
 const [blocked,setBlocked]=useState(false),[attempt,setAttempt]=useState(0),[reload,setReload]=useState(0);
 const alive=useRef(true),inFlight=useRef(false);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 useEffect(()=>{
  const c=new AbortController();
  void fetch("/api/life-legacy?key="+encodeURIComponent(key),{cache:"no-store",headers:{"X-MyARI-Owner":owner},signal:c.signal})
   .then(async r=>{
    const j=await r.json();
    if(!r.ok||!validate(key,j.record)||!Number.isSafeInteger(j.version)||j.version<0)throw Error("Private planner is unavailable.");
    if(!c.signal.aborted){setLoaded({data:j.record as T,version:j.version,snapshot:JSON.stringify(j.record)});setError("");setBlocked(false);}
   }).catch(()=>{if(!c.signal.aborted)setError("Unable to load private planner. Nothing was changed.");});
  return()=>c.abort();
 },[owner,key,reload]);
 const dirty=!!loaded&&JSON.stringify(loaded.data)!==loaded.snapshot;
 useEffect(()=>{
  if(!loaded||!dirty||blocked||saving||inFlight.current)return;
  const sent=loaded, timer=window.setTimeout(()=>{
   if(inFlight.current)return;
   inFlight.current=true;setSaving(true);
   void (async()=>{
    try{
     const r=await fetch("/api/life-legacy",{method:"POST",cache:"no-store",headers:{"content-type":"application/json","X-MyARI-Owner":owner},body:JSON.stringify({key,version:sent.version,record:sent.data})});
     const j=await r.json();
     if(!r.ok||j.version!==sent.version+1)throw Error(r.status===409?"This record changed elsewhere. Copy your edits before reloading.":"Save not confirmed. Keep this tab open and retry.");
     if(alive.current){setLoaded(old=>old?{...old,version:j.version,snapshot:JSON.stringify(sent.data)}:null);setError("");}
    }catch(e){if(alive.current){setError(e instanceof Error?e.message:"Save not confirmed.");setBlocked(true);}}
    finally{inFlight.current=false;if(alive.current)setSaving(false);}
   })();
  },650);
  return()=>window.clearTimeout(timer);
 },[attempt,blocked,dirty,key,loaded,owner,saving]);
 useEffect(()=>{
  if(!dirty&&!saving)return;
  const before=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue="";};
  window.addEventListener("beforeunload",before);return()=>window.removeEventListener("beforeunload",before);
 },[dirty,saving]);
 const edit=(fn:(d:T)=>T)=>setLoaded(old=>old?{...old,data:fn(old.data)}:old);
 const retry=()=>{if(loaded){setBlocked(false);setError("");setAttempt(a=>a+1);}else{setError("");setReload(a=>a+1);}};
 return {data:loaded?.data,edit,dirty,saving,error,retry};
}
function SaveStatus({record}:{record:{data?:PlannerRecord;dirty:boolean;saving:boolean;error:string;retry:()=>void}}){
 return <div className="ll-status" role="status">{record.error?<><span>{record.error}</span><button type="button" onClick={record.retry}>Retry</button></>:record.saving?"Saving…":record.dirty?"Unsaved changes":record.data?"Saved privately":"Loading…"}</div>;
}
const iconByGoal:Record<GoalId,string>={realty:"home_work",mortgage:"account_balance",myari:"laptop_mac",wellness:"favorite",family:"group",finances:"savings",travel:"flight",mission:"volunteer_activism",growth:"auto_stories"};
const personalGoals=GOALS.filter(g=>!["realty","mortgage","myari"].includes(g.id));
const businessGoals=GOALS.filter(g=>["realty","mortgage","myari"].includes(g.id));
function SymbolIcon({name}:{name:string}){return <span className="material-symbols-outlined ll-icon" aria-hidden="true">{name}</span>;}
function PrivatePlanner({owner,firstName}:{owner:string;firstName:string}){
 const [day,setDay]=useState(()=>plannerDate());
 const annual=useRecord<Annual>(owner,"annual");
 const [expanded,setExpanded]=useState<string|null>(null);
 const [readWeek,setReadWeek]=useState<number|null>(null);
 const selectedWeek=readWeek??weekFor(day),week=BIBLE[selectedWeek],a=annual.data;
 const readCount=a?.bible.reduce((sum,count)=>sum+count,0)??0;
 const editGoal=(id:GoalId,field:"target"|"next"|"progress",value:string|number)=>annual.edit(old=>({...old,goals:{...old.goals,[id]:{...old.goals[id],[field]:value}}}));
 function goalFields(id:GoalId){
  const g=GOALS.find(x=>x.id===id)!;
  const d=a?.goals[id];if(!d)return null;
  return <section className="ll-goal-form"><h3>{g.label}</h3><p>{g.hint}</p>
  <label>2027 goal<textarea maxLength={1500} value={d.target} onChange={e=>editGoal(id,"target",e.target.value)}/></label>
  <label>Next milestone<textarea maxLength={1500} value={d.next} onChange={e=>editGoal(id,"next",e.target.value)}/></label>
  <label>My progress: {d.progress}%<input type="range" min={0} max={100} value={d.progress} onChange={e=>editGoal(id,"progress",Number(e.target.value))}/></label>
  </section>;
 }
 return <div className="ll-root">
  <header className="ll-banner">
   <div><p className="ll-kicker">LIFE &amp; LEGACY 2027</p><h1>Welcome, {firstName||"Founder"}</h1><p>A year of purpose, faith &amp; intention.</p>{a?<label className="ll-word">My word for 2027<input maxLength={80} placeholder="Alignment" value={a.word} onChange={e=>annual.edit(old=>({...old,word:e.target.value}))}/></label>:null}</div>
  </header>
  <DailyPlanner key={day} owner={owner} day={day} onDate={date=>{setDay(date);setReadWeek(null);}}/>
  <section className="ll-card ll-faith"><div className="ll-head"><div><SymbolIcon name="menu_book"/><h2>Faith &amp; Bible</h2></div><span>{readCount} / 1,189 chapters</span></div>
   <progress max={1189} value={readCount} aria-label="Whole Bible progress"/>
   {a?<><label>Reading week<select value={selectedWeek} onChange={e=>setReadWeek(Number(e.target.value))}>{BIBLE.map((w,i)=><option key={w.week} value={i}>Week {w.week} · {w.range}</option>)}</select></label>
   <div className="ll-reading"><strong>{week.range}</strong><label>Chapters read this week<input type="number" min={0} max={week.count} value={a.bible[selectedWeek]} onChange={e=>{const n=Number(e.target.value);if(Number.isInteger(n)&&n>=0&&n<=week.count)annual.edit(old=>({...old,bible:old.bible.map((x,i)=>i===selectedWeek?n:x)}));}}/></label><button type="button" className="ll-action" onClick={()=>annual.edit(old=>({...old,bible:old.bible.map((x,i)=>i===selectedWeek?week.count:x)}))}>Mark week complete</button></div></>:null}
   <p className="ll-small">Read through all 66 books in 52 weeks. December 31 is for reflection or catch-up.</p>
  </section>
  <div className="ll-head ll-section-heading"><h2>My 2027 goals</h2><SaveStatus record={annual}/></div>
  {a?<><div className="ll-goals">
   <button type="button" className="ll-card ll-tile" aria-expanded={expanded==="business"} onClick={()=>setExpanded(expanded==="business"?null:"business")}><SymbolIcon name="business_center"/><span>My Businesses<small>Three businesses, one vision</small></span><span aria-hidden>→</span></button>
   {personalGoals.map(g=><button type="button" key={g.id} className="ll-card ll-tile" aria-expanded={expanded===g.id} onClick={()=>setExpanded(expanded===g.id?null:g.id)}><SymbolIcon name={iconByGoal[g.id]}/><span>{g.label}<small>{a.goals[g.id].progress}% complete</small></span><span aria-hidden>→</span></button>)}
  </div>
  {expanded?<section className="ll-card ll-expanded"><div className="ll-head"><h2>{expanded==="business"?"My Businesses":GOALS.find(g=>g.id===expanded)?.label}</h2><button type="button" className="ll-action" onClick={()=>setExpanded(null)}>Close</button></div>
  {expanded==="business"?<>{businessGoals.map(g=><div key={g.id}>{goalFields(g.id)}</div>)}<a href="/dashboard/goals" className="ll-link">Open existing Goals &amp; Performance →</a> <a href="/dashboard/tasks" className="ll-link">Open existing Tasks →</a></>:goalFields(expanded as GoalId)}
  {expanded==="wellness"?<div className="ll-pair"><label>Starting weight (optional)<input maxLength={40} value={a.wellness.start} onChange={e=>annual.edit(o=>({...o,wellness:{...o.wellness,start:e.target.value}}))}/></label><label>Personal wellness goal (optional)<input maxLength={80} value={a.wellness.personalGoal} onChange={e=>annual.edit(o=>({...o,wellness:{...o.wellness,personalGoal:e.target.value}}))}/></label></div>:null}
  </section>:null}
  <section className="ll-card ll-plan"><h2>Vision &amp; upcoming focus</h2><label>My 2027 vision<textarea value={a.vision} maxLength={1500} onChange={e=>annual.edit(o=>({...o,vision:e.target.value}))}/></label><div className="ll-goals">{(["quarter","month","week"] as const).map(k=><label key={k}>{k==="quarter"?"Quarterly":k==="month"?"Monthly":"Weekly"} focus<textarea maxLength={1500} value={a[k]} onChange={e=>annual.edit(o=>({...o,[k]:e.target.value}))}/></label>)}</div><SaveStatus record={annual}/></section>
  </>:null}
 </div>;
}
function DailyPlanner({owner,day,onDate}:{owner:string;day:string;onDate:(d:string)=>void}){
 const r=useRecord<Daily>(owner,day),d=r.data;
 return <section className="ll-daily"><div className="ll-head ll-section-heading"><h2>Today’s planner</h2><div><input aria-label="Planner date" type="date" min="2027-01-01" max="2027-12-31" value={day} disabled={r.dirty||r.saving} onChange={e=>{if(/^2027-\d{2}-\d{2}$/.test(e.target.value))onDate(e.target.value);}}/><SaveStatus record={r}/></div></div>
 {d?<div className="ll-top">
 <section className="ll-card"><h2>Today’s focus</h2>{d.priorities.map((p,i)=><div className="ll-check ll-priority" key={i}><input type="checkbox" aria-label={`Complete priority ${i+1}`} checked={p.done} onChange={e=>r.edit(o=>({...o,priorities:o.priorities.map((v,j)=>j===i?{...v,done:e.target.checked}:v)}))}/><input aria-label={`Priority ${i+1}`} maxLength={300} placeholder={`Priority ${i+1}`} value={p.text} onChange={e=>r.edit(o=>({...o,priorities:o.priorities.map((v,j)=>j===i?{...v,text:e.target.value}:v)}))}/></div>)}</section>
 <section className="ll-card"><h2>Daily habits</h2><div className="ll-habits">{HABITS.map((h,i)=><label className="ll-check" key={h}><input type="checkbox" checked={d.habits[i]} onChange={e=>r.edit(o=>({...o,habits:o.habits.map((v,j)=>i===j?e.target.checked:v)}))}/>{h}</label>)}</div><label>Weight check-in (optional)<input maxLength={40} value={d.weight} onChange={e=>r.edit(o=>({...o,weight:e.target.value}))}/></label></section>
 <section className="ll-card"><h2>Prayer &amp; reflection</h2><label>Prayer<textarea maxLength={1500} value={d.prayer} onChange={e=>r.edit(o=>({...o,prayer:e.target.value}))}/></label><label>Today’s gratitude or lesson<textarea maxLength={1500} value={d.reflection} onChange={e=>r.edit(o=>({...o,reflection:e.target.value}))}/></label></section>
 </div>:null}</section>;
}
export function LifeLegacy(){
 const {user,isLoaded}=useUser();
 if(!isLoaded||!user)return <p>Loading your private planner…</p>;
 return <PrivatePlanner key={user.id} owner={user.id} firstName={user.firstName??""}/>;
}
