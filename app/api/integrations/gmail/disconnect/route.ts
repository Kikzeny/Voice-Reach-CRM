import {requireUserId} from '@/lib/auth';
import {gmailPilotConfig} from '@/lib/integrations/gmail-pilot-config';
import {disconnectGmail} from '@/lib/integrations/gmail-connection';
import {NextResponse} from 'next/server';
export const runtime='nodejs';
export async function POST(request:Request){try{const owner=await requireUserId();const config=gmailPilotConfig(owner);if(!config||request.headers.get('origin')!==new URL(config.redirectUri).origin)return NextResponse.json({error:'Open settings to disconnect Gmail.'},{status:403});const result=await disconnectGmail(owner);return NextResponse.json(result,{headers:{'Cache-Control':'no-store'}});}catch{return NextResponse.json({error:'Gmail disconnect could not be completed. Refresh settings and try again.'},{status:409});}}
