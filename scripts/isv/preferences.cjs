// Synthetic subscriber only. Run after the existing release schema fixtures.
module.exports = async ({ db, q, ok, denied, id }) => {
  const account = "AC" + "f".repeat(32),
    number = "+14075550187",
    phone = "+14075550182";
  const owner = "subscriber",
    business = id(701),
    assignment = id(702),
    contact = id(703);
  await q(
    "insert into contacts(id,owner_id,phone) values($1,$2,$3),($4,'different',$3)",
    [contact, owner, phone, id(704)],
  );
  await q(
    "insert into isv_sending_businesses(id,owner_id,legal_name,website,responsible_party,verified_at,setup_version) values($1,$2,'Fixture Homes','https://example.test','agent',now(),repeat('b',64))",
    [business, owner],
  );
  await q(
    `insert into isv_provider_credentials(owner_id,account_sid,envelope) values($1,$2,'{"version":1,"keyId":"qa","iv":"x","tag":"x","ciphertext":"x"}')`,
    [owner, account],
  );
  await q(
    "insert into isv_sms_assignments(id,owner_id,business_id,account_sid,brand_sid,campaign_sid,messaging_service_sid,from_number,approved_purpose,registration_status,number_associated,verified_at,provider_evidence_reference,messaging_enabled,verification_source) values($1,$2,$3,$4,'BNqa','QEqa','MGqa',$5,'service','approved',true,now(),'fixture',false,'twilio_api')",
    [assignment, owner, business, account, number],
  );
  const call =
    "select isv_receive_preference($1,$2,$3,$4,$5,$6,$7,now()-$8::interval,$9,$10) as accepted";
  const args = (sid, body, kind, age = "0 seconds") => [
    owner,
    assignment,
    sid,
    "hash" + sid,
    phone,
    body,
    kind,
    age,
    account,
    number,
  ];
  const receive = async (...input) =>
    (await q(call, args(...input)))[0].accepted;
  const blocked = async () =>
    (
      await q(
        "select dnc and opt_out_requested and exists(select 1 from communication_suppressions where owner_id=$1 and phone=$2) and exists(select 1 from isv_sms_suppressions where owner_id=$1 and phone=$2) as result from contacts where id=$3",
        [owner, phone, contact],
      )
    )[0].result;
  for (const role of ["anon", "authenticated"]) {
    await db.exec("set role " + role);
    await denied(call, args("bad", "START", "start"));
    await db.exec("reset role");
  }
  await db.exec("set role service_role");
  await denied(call, ["different", ...args("bad", "STOP", "stop").slice(1)]);
  await receive("badcode", "JOIN CCCCCCCCCCCC", "join");
  ok(
    !(await q("select 1 from isv_sms_consent where owner_id=$1", [owner]))
      .length,
  );
  ok(await receive("signup", "JOIN BBBBBBBBBBBB", "join"));
  ok(
    (
      await q("select status from isv_sms_consent where owner_id=$1", [owner])
    )[0]?.status === "granted",
  );
  for (const word of ["START", "UNSTOP"]) {
    ok(await receive("stop" + word, "STOP", "stop"));
    ok(await blocked());
    ok(!(await receive("stop" + word, "STOP", "stop")));
    await receive("late" + word, word, "start", "1 hour");
    ok(await blocked());
    await receive("fresh" + word, word, "start");
    ok(
      (
        await q(
          "select preference from isv_inbound_messages where message_sid=$1",
          ["fresh" + word],
        )
      )[0].preference === "renewed",
    );
    ok(!(await blocked()));
    ok(
      !(
        await q(
          "select 1 from contacts where phone=$1 and (dnc or opt_out_requested)",
          [phone],
        )
      ).length,
    );
    ok(
      !(
        await q(
          "select 1 from isv_sms_assignments where id=$1 and messaging_enabled",
          [assignment],
        )
      ).length,
    );
  }
  const grant = (
    await q("select id from isv_sms_consent where owner_id=$1", [owner])
  )[0];
  const claim = async (key, cost = 100) =>
    (
      await q(
        "select isv_claim_service_reply($1,$2,$3,$4,$5,'hash',repeat('b',64),$6,$7,150,now()+interval '1 hour','Fixture: How can we help? Reply STOP to opt out.') as ok",
        [owner, assignment, contact, phone, key, grant.id, cost],
      )
    )[0].ok;
  ok(!(await claim("disabled")));
  await q("update isv_sms_assignments set messaging_enabled=true where id=$1", [
    assignment,
  ]);
  ok(await claim("first-reply"));
  ok((await q("select count(*)::int as n from engagement_events where owner_id=$1 and event_type='queued' and channel='sms'", [owner]))[0].n === 1);
  await denied("insert into engagement_events(owner_id,event_type,channel) values($1,'queued','email')", [owner]);
  ok(!(await claim("first-reply", 10)));
  ok(!(await claim("over-limit")));
  ok(
    (
      await q(
        "select sum(service_charge_micros)::int total from isv_sms_dispatches where owner_id=$1",
        [owner],
      )
    )[0].total === 100,
  );
  const hold = async (key) =>
    (
      await q("select isv_hold_unsubscribed($1,$2,$3,null) as ok", [
        owner,
        assignment,
        key,
      ])
    )[0].ok;
  ok(!(await hold("no-such-operation")));
  ok(await hold("first-reply"));
  ok(!(await claim("blocked-by-provider", 10)));
  await receive("afterProvider", "UNSTOP", "start");
  ok(await hold("first-reply"));
  ok(await claim("after-provider-renewal", 10));
  ok(
    (await q("select isv_service_usage($1)::int as used", [owner]))[0].used ===
      110,
  );
  ok(
    (await q("select isv_service_usage('different')::int as used"))[0].used ===
      0,
  );
  await receive("last", "STOP", "stop");
  ok(!(await claim("suppressed", 10)));
  await receive("freshSTART", "START", "start");
  ok(await blocked());
  await q("update contacts set dnc=true where id=$1", [contact]);
  await receive("afterDnc", "UNSTOP", "start");
  ok(await blocked());
  await db.exec("reset role");
};
