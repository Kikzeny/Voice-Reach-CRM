import "server-only";
import { requireUserId } from "@/lib/auth";
import { FOUNDER_ID } from "@/lib/billing/internal/policy";

// Disabled until reviewed private storage and isolated QA have passed. Never use a client-provided identity.
export function plannerAllowed(owner:string):boolean {
 if(process.env.LIFE_LEGACY_ENABLED!=="true")return false;
 // Founder data is available only on Production with an explicit database binding and live Clerk.
 // Never grant founder access on Preview, even if a shared Preview has live credentials.
 if(owner===FOUNDER_ID){
  const productionUrl=process.env.LIFE_LEGACY_PRODUCTION_SUPABASE_URL;
  return process.env.VERCEL_ENV==="production"&&!!productionUrl&&
   process.env.NEXT_PUBLIC_SUPABASE_URL===productionUrl&&(!process.env.SUPABASE_URL||process.env.SUPABASE_URL===productionUrl)&&
   !!process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY?.startsWith("pk_live_")&&!!process.env.CLERK_SECRET_KEY?.startsWith("sk_live_");
 }
 // Named synthetic QA only; never grants an ordinary Production account access.
 const qaOwner=process.env.LIFE_LEGACY_QA_OWNER_ID, qaUrl=process.env.LIFE_LEGACY_QA_SUPABASE_URL;
 return !!qaOwner&&owner===qaOwner&&!!qaUrl&&process.env.VERCEL_ENV==="preview"&&
  process.env.NEXT_PUBLIC_SUPABASE_URL===qaUrl&&(!process.env.SUPABASE_URL||process.env.SUPABASE_URL===qaUrl)&&
  !!process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY?.startsWith("pk_test_")&&!!process.env.CLERK_SECRET_KEY?.startsWith("sk_test_");
}
export async function plannerOwner():Promise<string|null>{
 try{const owner=await requireUserId();return plannerAllowed(owner)?owner:null;}catch{return null;}
}
