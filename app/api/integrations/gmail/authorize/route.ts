import {requireUserId} from '@/lib/auth';
import {beginGmailAuthorization} from '@/lib/integrations/gmail-oauth-candidate';
import {gmailPilotConfig,GMAIL_COOKIE,GMAIL_COOKIE_PATH} from '@/lib/integrations/gmail-pilot-config';
import {supabaseAdmin} from '@/lib/supabaseAdmin';
import {NextResponse} from 'next/server';
export const runtime='nodejs';
export async function POST(request:Request) {
  try {
    const owner=await requireUserId(); const config=gmailPilotConfig(owner);
    if(!config) return NextResponse.json({error:'Gmail connection is not available for this workspace yet.'},{status:503});
    if(request.headers.get('origin')!==new URL(config.redirectUri).origin) return NextResponse.json({error:'Open settings to connect Gmail.'},{status:403});
    const existing=await supabaseAdmin.from('integration_connections').select('id').eq('owner_id',owner).eq('provider','gmail').maybeSingle();
    if(existing.error||existing.data) return NextResponse.json({error:'Gmail connection is already set up or unavailable. Review your connection.'},{status:409});
    const auth=beginGmailAuthorization(config,owner); const response=NextResponse.redirect(auth.url,303);
    response.cookies.set(GMAIL_COOKIE,auth.cookie,{httpOnly:true,secure:true,sameSite:'lax',maxAge:600,path:GMAIL_COOKIE_PATH});
    response.headers.set('Cache-Control','no-store'); response.headers.set('Referrer-Policy','no-referrer'); return response;
  } catch {return NextResponse.json({error:'Unable to start Gmail authorization.'},{status:400});}
}
