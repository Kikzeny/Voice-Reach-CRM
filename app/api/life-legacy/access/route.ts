import { plannerOwner } from "@/lib/life-legacy/access";
export const dynamic="force-dynamic";
export async function GET(request:Request){
 const owner=await plannerOwner();
 const enabled=!!owner&&request.headers.get("X-MyARI-Owner")===owner;
 return Response.json({enabled},{status:enabled?200:404,headers:{"Cache-Control":"private, no-store","Vary":"Cookie, Authorization"}});
}
