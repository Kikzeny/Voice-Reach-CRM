const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path");
const { PGlite } = require(
  process.env.MYARI_PGLITE_MODULE || "@electric-sql/pglite",
);
(async () => {
  const db = new PGlite();
  let checks = 0;
  const q = async (s, p) => (await db.query(s, p)).rows;
  const ok = (v) => {
    assert(v);
    checks++;
  };
  const denied = async (s, p) => {
    let failed = false;
    try {
      await q(s, p);
    } catch {
      failed = true;
    }
    ok(failed);
  };
  await db.exec(
    "create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to service_role;create table contacts(id uuid primary key,owner_id text,phone text,dnc boolean default false,opt_out_requested boolean default false);grant select on contacts to service_role;",
  );
  let fixtureSQL = fs.readFileSync(
    path.join(__dirname, "isv/existing-schema-fixture.sql"),
    "utf8",
  );
  if (process.argv.includes("--release-prerequisites")) {
    await db.exec(
      fs.readFileSync(
        path.join(
          __dirname,
          "../docs/messaging-isv/release/00_inbound_prerequisites.sql",
        ),
        "utf8",
      ),
    );
    fixtureSQL = fixtureSQL
      .replace(/^create table inbound_communications.*\n/gm, "")
      .replace(/^create table communication_suppressions.*\n/gm, "");
  }
  await db.exec(fixtureSQL);
  const sql = fs.readFileSync(
    path.join(
      __dirname,
      "../supabase/migrations/20261113201305_isv_sms_infrastructure.sql",
    ),
    "utf8",
  );
  await db.exec("begin;" + sql.replace(/^begin;|^commit;/gm, "") + "rollback;");
  ok(
    (await q("select to_regclass('public.isv_sms_assignments') as t"))[0].t ===
      null,
  );
  await db.exec(sql);
  const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    account = "AC" + "a".repeat(32),
    phone = "+14075550100";
  await q(
    "insert into contacts(id,owner_id,phone) values($1,$2,$3),($4,$5,$6)",
    [id(1), "A", phone, id(2), "B", phone],
  );
  await q(
    "insert into isv_sending_businesses(id,owner_id,legal_name,website,responsible_party,verified_at) values($1,$2,$3,$4,$5,now()),($6,$7,$8,$4,$5,now())",
    [
      id(3),
      "A",
      "Synthetic A",
      "https://example.test",
      "agent",
      id(4),
      "B",
      "Synthetic B",
    ],
  );
  const envelope = {
    version: 1,
    keyId: "test",
    iv: "nonce",
    tag: "tag",
    ciphertext: "synthetic",
  };
  await q(
    "insert into isv_provider_credentials(owner_id,account_sid,envelope) values($1,$2,$3)",
    ["A", account, envelope],
  );
  await q(
    "insert into isv_sms_assignments(id,owner_id,business_id,account_sid,brand_sid,campaign_sid,messaging_service_sid,from_number,approved_purpose,registration_status,number_associated,verified_at,provider_evidence_reference,messaging_enabled,verification_source) values($1,'A',$2,$3,'BNsynthetic','CMsynthetic','MGsynthetic',$4,'followup','approved',true,now(),'synthetic fixture',true,'twilio_api')",
    [id(5), id(3), account, "+14075550199"],
  );
  const consent = async (owner, contact, business, status = "granted") =>
    q(
      "insert into isv_sms_consent(owner_id,business_id,contact_id,campaign_sid,phone,purpose,status,source,disclosure_version,proof_reference,captured_at) values($1,$2,$3,'CMsynthetic',$4,'followup',$5,'synthetic','v1','synthetic evidence',now())",
      [owner, business, contact, phone, status],
    );
  await denied(
    "insert into isv_sms_consent(owner_id,business_id,contact_id,campaign_sid,phone,purpose,status,source,disclosure_version,proof_reference,captured_at) values('A',$1,$2,'CMsynthetic',$3,'followup','granted','test','v1','test',now())",
    [id(3), id(2), phone],
  );
  const claim = (key, owner = "A", contact = id(1)) =>
    q("select isv_claim_sms($1,$2,$3,$4,$5,$6) as ok", [
      owner,
      id(5),
      contact,
      phone,
      key,
      "hash",
    ]);
  ok(!(await claim("missing-consent"))[0].ok);
  await consent("A", id(1), id(3));
  await db.exec("set role service_role");
  ok((await claim("first"))[0].ok);
  ok(!(await claim("first"))[0].ok);
  ok(!(await claim("other", "B", id(2)))[0].ok);
  ok(!(await claim("wrong-contact", "A", id(2)))[0].ok);
  await q(
    "update isv_sms_assignments set verified_at=now()-interval '2 days' where owner_id='A'",
  );
  ok(!(await claim("stale"))[0].ok);
  await q(
    "update isv_sms_assignments set verified_at=now(),registration_status='pending' where owner_id='A'",
  );
  ok(!(await claim("pending"))[0].ok);
  await q(
    "update isv_sms_assignments set registration_status='approved' where owner_id='A'",
  );
  const receive = (sid, hash = "body", kind = "stop", contact = id(1)) =>
    q("select isv_receive_sms($1,$2,$3,$4,$5,$6,$7,$8) as ok", [
      "A",
      id(5),
      sid,
      hash,
      phone,
      "STOP",
      kind,
      contact,
    ]);
  ok((await receive("SMstop"))[0].ok);
  ok(!(await receive("SMstop"))[0].ok);
  await denied("select isv_receive_sms($1,$2,$3,$4,$5,$6,$7,$8)", [
    "A",
    id(5),
    "SMstop",
    "tampered",
    phone,
    "STOP",
    "stop",
    id(1),
  ]);
  ok(!(await claim("post-stop"))[0].ok);
  await q("select isv_receive_sms($1,$2,$3,$4,$5,$6,$7,$8)", ["A",id(5),"SMstart-after-stop","start-hash",phone,"START","reply",id(1)]);
  ok(!(await claim("post-start"))[0].ok);
  ok((await q("select count(*)::int n from isv_sms_suppressions where owner_id='A'"))[0].n===1);
  ok((await q("select count(*)::int n from communication_suppressions where owner_id='A'"))[0].n===1);
  ok((await q("select dnc,opt_out_requested from contacts where id=$1",[id(1)]))[0].dnc===true);
  ok(
    (
      await q(
        "select count(*)::int as n from inbound_communications where owner_id='A'",
      )
    )[0].n === 2,
  );
  ok(
    (
      await q(
        "select count(*)::int as n from engagement_events where owner_id='A' and event_type='opt_out'",
      )
    )[0].n === 1,
  );
  ok(
    (await q("select dnc from contacts where id=$1", [id(1)]))[0].dnc === true,
  );
  await q(
    "update isv_sms_dispatches set provider_sid='SMdelivered' where owner_id='A' and operation_key='first'",
  );
  await db.exec("reset role");
  await q(
    "insert into outbound_messages values($1,'A','twilio','SMdelivered')",
    [id(20)],
  );
  await db.exec("set role service_role");
  ok(
    (
      await q(
        "select isv_record_delivery('A',$1,'SMdelivered','delivered','hash') as ok",
        [id(5)],
      )
    )[0].ok,
  );
  ok(
    !(
      await q(
        "select isv_record_delivery('A',$1,'SMdelivered','delivered','hash') as ok",
        [id(5)],
      )
    )[0].ok,
  );
  await db.exec("reset role");
  ok(
    (
      await q(
        "select count(*)::int as n from outbound_delivery_events where owner_id='A'",
      )
    )[0].n === 1,
  );
  await db.exec("set role service_role");
  ok(
    (await q("select count(*)::int as n from isv_sms_suppressions"))[0].n === 1,
  );
  ok(
    (
      await q(
        "select count(*)::int as n from isv_sms_audit where event='STOP_SUPPRESSED'",
      )
    )[0].n === 1,
  );
  await denied("select isv_receive_sms($1,$2,$3,$4,$5,$6,$7,$8)", [
    "A",
    id(5),
    "SMwrong",
    "body",
    phone,
    "hello",
    "reply",
    id(2),
  ]);
  ok(
    (
      await q(
        "select count(*)::int as n from isv_webhook_receipts where event_sid='SMwrong'",
      )
    )[0].n === 0,
  );
  ok(
    (
      await q("select isv_rotate_credential($1,$2,$3,$4) as ok", [
        "A",
        account,
        1,
        envelope,
      ])
    )[0].ok,
  );
  ok(
    !(
      await q("select isv_rotate_credential($1,$2,$3,$4) as ok", [
        "A",
        account,
        1,
        envelope,
      ])
    )[0].ok,
  );
  // Normalized numbers associate correctly, but duplicate owned contacts remain unassociated.
  await q("update contacts set phone='(407) 555-0100' where id=$1", [id(1)]);
  await q(
    "select isv_receive_sms('A',$1,'SMformatted','format',$2,'hello','reply',null)",
    [id(5), phone],
  );
  ok(
    (
      await q(
        "select contact_id from isv_inbound_messages where message_sid='SMformatted'",
      )
    )[0].contact_id === id(1),
  );
  await db.exec("reset role");
  await q("insert into contacts(id,owner_id,phone) values($1,'A',$2)", [
    id(22),
    phone,
  ]);
  await db.exec("set role service_role");
  await q(
    "select isv_receive_sms('A',$1,'SMambiguous','ambiguous',$2,'hello','reply',null)",
    [id(5), phone],
  );
  ok(
    (
      await q(
        "select contact_id from isv_inbound_messages where message_sid='SMambiguous'",
      )
    )[0].contact_id === null,
  );
  // A signed callback can precede the provider response and CRM reference persistence.
  ok(
    (
      await q(
        "select isv_record_delivery('A',$1,'SMearly','delivered','early') as ok",
        [id(5)],
      )
    )[0].ok,
  );
  await q(
    "update isv_sms_dispatches set provider_sid='SMearly' where owner_id='A' and operation_key='first'",
  );
  await db.exec("reset role");
  await q("insert into outbound_messages values($1,'A','twilio','SMearly')", [
    id(21),
  ]);
  await db.exec("set role service_role");
  ok(
    (await q("select isv_project_delivery('A',$1) as n", [id(21)]))[0].n === 1,
  );
  ok(
    (await q("select isv_project_delivery('A',$1) as n", [id(21)]))[0].n === 0,
  );
  ok(
    (await q("select isv_project_delivery('B',$1) as n", [id(21)]))[0].n === 0,
  );
  const submitted = await q(
    "select isv_save_registration('A','Updated Synthetic','https://example.test','brokerage','synthetic authorization','version2') as id",
  );
  ok(submitted[0].id === id(3));
  ok(
    (
      await q(
        "select verified_at from isv_sending_businesses where owner_id='A'",
      )
    )[0].verified_at === null,
  );
  ok(
    (
      await q(
        "select messaging_enabled from isv_sms_assignments where owner_id='A'",
      )
    )[0].messaging_enabled === false,
  );
  for (const role of ["anon", "authenticated"]) {
    await db.exec("reset role;set role " + role);
    await denied("select * from isv_provider_credentials");
    await denied("select isv_claim_sms($1,$2,$3,$4,$5,$6)", [
      "A",
      id(5),
      id(1),
      phone,
      "client",
      "hash",
    ]);
  }
  await db.exec("reset role");
  const policies = await q(
    "select relname,relrowsecurity from pg_class where relname like 'isv_%' and relkind='r'",
  );
  ok(policies.length === 9 && policies.every((r) => r.relrowsecurity));
  // Concurrent promises on one embedded PostgreSQL connection prove serialized ordering, not a multi-backend race test.
  const responses = await Promise.all(
    Array.from({ length: 20 }, (_, n) => claim("queued-" + n)),
  );
  ok(responses.every((r) => !r[0].ok));
  await db.exec(fs.readFileSync(path.join(__dirname, "../docs/sms-customer-care/00_tollfree_compatibility.sql"), "utf8"));
  await db.exec(fs.readFileSync(path.join(__dirname, "../docs/sms-customer-care/833-schema.proposed.sql"), "utf8"));
  await db.exec(fs.readFileSync(path.join(__dirname, "../docs/sms-customer-care/04-consent-review.sql"), "utf8"));
  await db.exec(fs.readFileSync(path.join(__dirname, "../docs/sms-customer-care/05-single-test.sql"), "utf8"));
  const careOwner = "user_3K3RSKGuUrGj35waMWovWke7S9K";
  const careAccount = "AC"+"b".repeat(32);
  const carePhoneSid = "PN38f7779bb9d566b26a53380074699028";
  const careService = null;
  const verification = "HH778d7e5e2b869c6212035c6ac543808c";
  await q("insert into contacts(id,owner_id,phone) values($1,$2,$3)", [id(121), careOwner, phone]);
  await q("insert into isv_sending_businesses(id,owner_id,legal_name,website,responsible_party,verified_at) values($1,$2,'Kikzeny Cartagena LLC','https://example.test','agent',now())", [id(122), careOwner]);
  await q("insert into isv_provider_credentials(owner_id,account_sid,envelope) values($1,$2,$3)", [careOwner, careAccount, envelope]);
  await q(`insert into isv_sms_assignments(id,owner_id,business_id,account_sid,phone_sid,messaging_service_sid,from_number,approved_purpose,registration_status,number_associated,verified_at,provider_evidence_reference,messaging_enabled,verification_source,registration_kind,tollfree_verification_sid)
    values($1,$2,$3,$4,$5,$6,'+18339977884','service','approved',true,now(),'synthetic',true,'twilio_api','toll_free',$7)`,
    [id(123), careOwner, id(122), careAccount, carePhoneSid, careService, verification]);
  const careReserve = async (suffix, segments = 1, actor = careOwner) =>
    (await q("select customer_care_sms_reserve($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) as ok",
      [actor, id(123), id(121), phone, "care:" + suffix.repeat(64), "hash", "Synthetic appointment", segments, careAccount, carePhoneSid, careService]))[0].ok;
  ok(!await careReserve("a"));
  await q(`insert into customer_care_sms_policy(owner_id,assignment_id,account_sid,phone_sid,service_sid,enabled,expires_at,evidence_reference,cents_cap,opening_micros,opening_month,segment_micros)
    values($1,$2,$3,$4,$5,true,now()+interval '1 day','synthetic ceiling only',2,0,date_trunc('month',now() at time zone 'UTC')::date,10000)`,
    [careOwner,id(123),careAccount,carePhoneSid,careService]);
  ok(!await careReserve("a"));
  await q(`insert into isv_sms_consent(owner_id,business_id,contact_id,tollfree_verification_sid,phone,purpose,status,source,disclosure_version,proof_reference,captured_at)
    values($1,$2,$3,$4,$5,'service','granted','verified_customer_care_confirmation','v1','synthetic evidence',now())`,
    [careOwner,id(122),id(121),verification,phone]);
  await q("update customer_care_sms_policy set test_only=true,test_total_micros=15000,test_contact_id=$1,test_operation_key=$2,test_payload_hash='hash' where owner_id=$3",[id(121),'care:'+'b'.repeat(64),careOwner]);
  ok(!await careReserve('a'));
  await q("update customer_care_sms_policy set test_operation_key=$1,test_payload_hash='different' where owner_id=$2",['care:'+'a'.repeat(64),careOwner]);ok(!await careReserve('a'));
  await db.exec('begin');await q("update customer_care_sms_policy set test_operation_key=$1,test_payload_hash='hash' where owner_id=$2",['care:'+'a'.repeat(64),careOwner]);
  ok(await careReserve('a'));ok((await q("select reserved_micros::int n from customer_care_sms_messages where owner_id=$1",[careOwner]))[0].n===15000);await db.exec('rollback');
  await q("update customer_care_sms_policy set test_only=false where owner_id=$1",[careOwner]);
  await db.exec("set role authenticated");
  let clientDenied = false;
  try { await careReserve("a"); } catch { clientDenied = true; }
  ok(clientDenied);
  await db.exec("set role service_role");
  ok(!await careReserve("a", 1, "A"));
  ok(!await careReserve("a", 3));
  ok(await careReserve("a"));
  ok(!await careReserve("a"));
  ok(!await careReserve("b"));
  await q("update isv_sms_dispatches set state='sent' where owner_id=$1", [careOwner]);
  ok(!await careReserve("b", 2));
  ok(await careReserve("b"));
  ok(!await careReserve("c"));
  await q("select isv_receive_sms($1,$2,'SM-care-stop','hash',$3,'STOP','stop',null)", [careOwner,id(123),phone]);
  await q("select isv_receive_sms($1,$2,'SM-care-start','hash',$3,'START','reply',null)",[careOwner,id(123),phone]);
  ok((await q("select count(*)::int n from isv_sms_suppressions where owner_id=$1 and phone=$2",[careOwner,phone]))[0].n===1);
  ok(!await careReserve('after-start'));
  await db.exec("reset role");
  await q("update customer_care_sms_policy set cents_cap=4 where owner_id=$1", [careOwner]);
  ok(!await careReserve("c"));
  ok((await q("select count(*)::int as n from customer_care_sms_messages"))[0].n===2);
  // Operational service evidence: no public preference or arbitrary contact consent becomes a grant.
  await db.exec("reset role");
  const careContact=id(125),carePhone='+14075550125',receipt=id(130);
  await q("insert into contacts(id,owner_id,phone) values($1,$2,$3)",[careContact,careOwner,carePhone]);
  await q("update isv_sms_assignments set verification_source='twilio_console_review' where owner_id=$1",[careOwner]);
  await db.exec('begin');
  const oneKey='care:'+'e'.repeat(64), oneBody="KikRealty: Thanks for your home-search inquiry! I'd be happy to help you explore your options. Reply STOP to opt out or HELP for help.", oneHash='1'.repeat(64);
  await q("update customer_care_sms_policy set test_only=true, enabled=true,expires_at=now()+interval '14 minutes',test_total_micros=5000000,cents_cap=500,test_contact_id=$1,test_operation_key=$2,test_payload_hash=$3,evidence_reference=$4 where owner_id=$5",
    [careContact,oneKey,oneHash,'owner-test:'+oneHash,careOwner]);
  const once=async(body=oneBody)=>(await q("select customer_care_sms_reserve($1,$2,$3,$4,$5,$6,$7,1,$8,$9,null) as ok",
    [careOwner,id(123),careContact,carePhone,oneKey,oneHash,body,careAccount,carePhoneSid]))[0].ok;
  ok(!await once());
  await q("insert into audit_logs(id,owner_id,entity_id,entity_type,action,metadata) values($1,$2,$3,'customer_care_consent','OWNER_SINGLE_SMS_AUTHORIZED',$4)",
    [id(144),careOwner,careContact,{phone:carePhone,scope:'one_internal_home_search',operation:oneKey,payload:oneHash,verification,body:oneBody,method:'written',marketing:false,recurring:false}]);
  ok(!await once("modified"));
  ok(!await once()); // other reserved costs would take the total over the cap
  await db.exec("update isv_sms_dispatches set state='sent' where operation_key like 'care:%'; update customer_care_sms_messages set created_at=now()-interval '2 months'");
  await db.exec("set role service_role");
  ok(await once());
  ok(!await once());
  await db.exec('rollback');
  const evidence={phone:carePhone,service:true,marketing:false,verificationSid:verification,capturedAt:new Date(Date.now()-60000).toISOString(),permissionProof:'SYNTHETIC recorded opt-in',confirmationEvidence:'SYNTHETIC existing confirmation',disclosureVersion:'v1'};
  await q("insert into audit_logs(id,owner_id,entity_id,entity_type,action,metadata) values($1,$2,$3,'customer_care_consent','CUSTOMER_CARE_EVIDENCE_RECORDED',$4)",[receipt,careOwner,careContact,evidence]);
  const review=(actor=careOwner,decision='approve',ref='SYNTHETIC reviewed evidence')=>q('select customer_care_consent_review($1,$2,$3,$4,$5) ok',[actor,careContact,receipt,decision,ref]);
  await db.exec('set role service_role');ok((await review())[0].ok);ok(!(await review())[0].ok);
  await assert.rejects(()=>review(careOwner,'approve','Different proof'),/CARE_REVIEW_CONFLICT/);checks++;
  await assert.rejects(()=>review('ordinary'),/CARE_REVIEW_INVALID/);checks++;
  await db.exec('reset role');await q("update contacts set phone='+14075550126' where id=$1",[careContact]);await db.exec('set role service_role');
  ok((await review(careOwner,'revoke'))[0].ok);
  await assert.rejects(()=>review(careOwner,'approve','SYNTHETIC reviewed evidence'),/CARE_CONTACT_CHANGED|CARE_EVIDENCE_OR_SUPPRESSION_HOLD/);checks++;
  ok((await q("select count(*)::int n from isv_sms_suppressions where owner_id=$1 and phone=$2",[careOwner,carePhone]))[0].n===1);
  await db.exec('reset role');await assert.rejects(()=>q("update audit_logs set metadata='{}' where id=$1",[receipt]),/CARE_EVIDENCE_IMMUTABLE/);checks++;
  await assert.rejects(()=>q("delete from audit_logs where id=$1",[receipt]),/CARE_EVIDENCE_IMMUTABLE/);checks++;
  for(const role of ['anon','authenticated']){await db.exec('set role '+role);await assert.rejects(()=>review(),/permission denied/);checks++;await db.exec('reset role');}
  await db.exec(fs.readFileSync(path.join(__dirname, "../docs/messaging-isv/release/02_sms_preferences.sql"), "utf8"));
  await require("./isv/preferences.cjs")({ db,q,ok,denied,id });
  await db.close();
  console.log(
    JSON.stringify({
      result: "PASS",
      checks,
      engine: "PGlite PostgreSQL",
      scope:
        "Migration, transactional rollback, grants, RLS, ownership, replay, STOP, rotation CAS; multi-backend concurrency still requires hosted PostgreSQL",
    }),
  );
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});

