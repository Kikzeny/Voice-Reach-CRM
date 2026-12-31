"use client";
import { useUser } from "@clerk/nextjs";
import { useEffect,useState } from "react";
export function LifeLegacyNavigation({pathname,onClose}:{pathname:string;onClose?:()=>void}){
 const {user,isLoaded}=useUser(), owner=user?.id;
 const [allowed,setAllowed]=useState("");
 useEffect(()=>{
  if(!isLoaded||!owner)return;
  const c=new AbortController();
  void fetch("/api/life-legacy/access",{headers:{"X-MyARI-Owner":owner},cache:"no-store",signal:c.signal})
    .then(async r=>{if(r.ok&&(await r.json()).enabled===true&&!c.signal.aborted)setAllowed(owner);else if(!c.signal.aborted)setAllowed("");})
    .catch(()=>{if(!c.signal.aborted)setAllowed("");});
  return ()=>c.abort();
 },[owner,isLoaded,pathname]);
 return isLoaded&&owner&&allowed===owner?<a href="/dashboard/life-legacy" onClick={onClose} aria-current={pathname==="/dashboard/life-legacy"?"page":undefined} className="dashboard-nav-item flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-[14px]" style={pathname==="/dashboard/life-legacy"?{background:"#f0dedb",color:"#774b49"}:undefined}><span aria-hidden className="material-symbols-outlined">local_florist</span>Life &amp; Legacy</a>:null;
}
