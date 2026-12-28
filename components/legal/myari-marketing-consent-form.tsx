"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { MYARI_SMS, MYARI_SMS_DISCLOSURE } from "@/lib/messaging/myari-marketing/program";
export function MyariMarketingConsentForm() {
  const [isolated,setIsolated]=useState(false);
  useEffect(()=>{if(window.fbq || window.gtag){ window.location.replace(window.location.href); return; } setIsolated(true);},[]);
  const [phone,setPhone]=useState("");
  const [marketing,setMarketing]=useState(false);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [saved,setSaved]=useState(false);
  const operation=useRef<string|null>(null);
  const inflight=useRef(false);
  async function submit(event:React.FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(inflight.current)return;
    inflight.current=true;setBusy(true);setSaved(false);setMessage("Saving your preference…");
    operation.current ??= crypto.randomUUID();
    try{
      const response=await fetch("/api/public/sms-consent/myari",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({requestId:operation.current,phone,marketing,version:MYARI_SMS.version,website:String(new FormData(event.currentTarget).get("website")||"")}),signal:AbortSignal.timeout(15000)});
      const result=await response.json();
      if(!response.ok||result.success!==true||result.data?.saved!==true) throw Error("not_saved");
      setSaved(true);
      setMessage(marketing?"Preference saved. Receipt "+result.data.receiptId+". No text was sent. Your number and consent must be verified before enrollment.":"Preference saved. No marketing SMS consent was granted and no text was sent. Receipt "+result.data.receiptId+".");
    }catch{setMessage("Save failed. Your choice remains here. Please retry; do not assume consent was saved.");}
    finally{inflight.current=false;setBusy(false);}
  }
  if(!isolated)return <p role="status">Preparing your private preferences…</p>;
  return <form onSubmit={submit} className="mt-8 rounded-2xl border border-outline-variant/25 bg-white p-6 shadow-sm" aria-label="MyARI marketing SMS preferences">
    <h2 className="font-serif text-2xl text-[#154437]">Your SMS preference</h2>
    <p className="mt-3">The choice below is optional and starts unchecked. You can use or purchase MyARI without agreeing to promotional texts.</p>
    <fieldset disabled={busy} className="mt-5 space-y-5">
      <label className="block font-medium">US mobile number<input type="tel" autoComplete="tel" name="phone" required maxLength={32} value={phone} onChange={e=>{const next=e.target.value;if(phone.replace(/\D/g,"")!==next.replace(/\D/g,""))setMarketing(false);setPhone(next);operation.current=null;setSaved(false);setMessage("");}} className="mt-2 block w-full rounded-lg border border-outline-variant/40 bg-ivory p-3"/></label>
      <label className="flex items-start gap-3"><input type="checkbox" name="marketing" checked={marketing} onChange={e=>{setMarketing(e.target.checked);operation.current=null;setSaved(false);setMessage("");}} className="mt-1 h-5 w-5 shrink-0"/><span>{MYARI_SMS_DISCLOSURE}</span></label>
      <label className="hidden" aria-hidden="true">Leave blank<input name="website" tabIndex={-1} autoComplete="off"/></label>
      <p>Read the <Link className="underline" href={MYARI_SMS.path+"/privacy"}>SMS Privacy Policy</Link> and <Link className="underline" href={MYARI_SMS.path+"/terms"}>SMS Terms</Link>. This preference is only for MyARI software marketing, not real estate or third-party messages.</p>
      <button type="submit" className="rounded-full bg-[#154437] px-6 py-3 font-semibold text-white disabled:opacity-60">{busy?"Saving…":"Save preference"}</button>
    </fieldset>
    <p role={saved?"status":"alert"} aria-live="polite" className="mt-4 break-words">{message}</p>
  </form>;
}
