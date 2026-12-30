import {requireUserId} from '@/lib/auth';
import {completeGmailAuthorization} from '@/lib/integrations/gmail-oauth-candidate';
import {gmailPilotConfig,GMAIL_COOKIE,GMAIL_COOKIE_PATH} from '@/lib/integrations/gmail-pilot-config';
import {supabaseAdmin} from '@/lib/supabaseAdmin';
import {cookies} from 'next/headers';
import {NextResponse} from 'next/server';
export const runtime='nodejs';
export async function GET(request:Request) {
  let trustedRedirect:string|null=null;
  const result=(success:boolean)=>{
    const response=trustedRedirect?NextResponse.redirect(new URL('/dashboard/settings?tab=integrations&gmail='+(success?'connected':'error'),trustedRedirect),303):NextResponse.json({connected:false,message:'Gmail authorization could not be completed. Return to settings to retry.'},{status:400});
    response.cookies.set(GMAIL_COOKIE,'',{httpOnly:true,secure:true,sameSite:'lax',maxAge:0,path:GMAIL_COOKIE_PATH});
    response.headers.set('Cache-Control','no-store');response.headers.set('Referrer-Policy','no-referrer');return response;
  };
  try {
    const owner=await requireUserId();const config=gmailPilotConfig(owner);const url=new URL(request.url);
    if(!config||url.origin!==new URL(config.redirectUri).origin) return result(false);
    trustedRedirect=config.redirectUri;
    if(url.searchParams.has('error')) return result(false);
    const cookie=(await cookies()).get(GMAIL_COOKIE)?.value;
    const code=url.searchParams.get('code'),state=url.searchParams.get('state');
    if(!cookie||!code||!state||url.searchParams.getAll('code').length!==1||url.searchParams.getAll('state').length!==1) return result(false);
    // Expire the browser state on every outcome; provider authorization code is single-use.
    // Insert only; unique(owner,provider) makes concurrent callbacks unable to replace credentials.
    const row=await completeGmailAuthorization(config,owner,cookie,state,code,fetch);
    const created=await supabaseAdmin.from('integration_connections').insert(row);
    if(created.error)return result(false);
    return result(true);
  } catch{return result(false);}
}
