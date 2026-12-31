import {requireUserId} from '@/lib/auth';
import {gmailConnectionStatus} from '@/lib/integrations/gmail-connection';
import {NextResponse} from 'next/server';
export const runtime='nodejs';
export async function GET(){try{return NextResponse.json(await gmailConnectionStatus(await requireUserId()),{headers:{'Cache-Control':'no-store'}});}catch{return NextResponse.json({state:'unavailable',connected:false,canConnect:false,account:null},{status:503,headers:{'Cache-Control':'no-store'}});}}
