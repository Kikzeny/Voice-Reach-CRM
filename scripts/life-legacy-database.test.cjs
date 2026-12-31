const fs=require("node:fs"),assert=require("node:assert/strict"),{PGlite}=require("@electric-sql/pglite");
(async()=>{const db=new PGlite();try{
 await db.exec("create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to service_role;alter default privileges in schema public grant all on tables to anon,authenticated,service_role;create table crm_keep(id int);insert into crm_keep values(1);");
 await db.exec(fs.readFileSync("docs/life-legacy/PRIVATE_STORAGE_REVIEW.sql","utf8"));
 const q=async(s,p)=>(await db.query(s,p)).rows;
 for(const role of ["anon","authenticated"]){assert.equal((await q("select has_table_privilege($1,'public.private_life_legacy','SELECT') as allowed",[role]))[0].allowed,false);assert.equal((await q("select has_function_privilege($1,'public.save_private_life_legacy(text,text,integer,jsonb)','EXECUTE') as allowed",[role]))[0].allowed,false);}
 await db.exec("set role service_role");
 const save=async(owner,key,version,payload)=>(await q("select public.save_private_life_legacy($1,$2,$3,$4::jsonb) as result",[owner,key,version,JSON.stringify(payload)])).map(x=>x.result);
 assert.equal((await save("synthetic-a","annual",0,{goal:"private A"}))[0].version,1);
 assert.equal((await save("synthetic-b","annual",0,{goal:"private B"}))[0].version,1);
 await assert.rejects(()=>save("synthetic-a","annual",0,{goal:"overwrite"}),/LIFE_LEGACY_CONFLICT/);
 assert.equal((await save("synthetic-a","annual",1,{goal:"updated A"}))[0].version,2);
 await assert.rejects(()=>save("synthetic-a","annual",1,{goal:"stale"}),/LIFE_LEGACY_CONFLICT/);
 assert.deepEqual((await q("select payload from private_life_legacy where owner_id='synthetic-b'"))[0].payload,{goal:"private B"});
 await assert.rejects(()=>q("delete from private_life_legacy"),/permission denied/);
 await db.exec("reset role");assert.equal((await q("select count(*)::int n from crm_keep"))[0].n,1);
 console.log("PASS: private SQL ACL, optimistic conflicts, independent owner records and unrelated data preservation.");
 }finally{await db.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
