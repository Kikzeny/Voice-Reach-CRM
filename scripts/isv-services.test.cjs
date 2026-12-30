const assert = require("node:assert/strict"),
  { randomBytes, createHmac } = require("node:crypto");
const { fixture } = require("./campaign-audit/harness.cjs");
(async () => {
  let checks = 0;
  const ok = (v) => {
    assert(v);
    checks++;
  };
  const rejects = async (fn) => {
    let failed = false;
    try {
      await fn();
    } catch {
      failed = true;
    }
    ok(failed);
  };
  const f = fixture(),
    db = f.stubs["@/lib/supabaseAdmin"].supabaseAdmin;
  const owner = f.owner,
    account = "AC" + "a".repeat(32),
    otherAccount = "AC" + "b".repeat(32),
    key = randomBytes(32);
  process.env.TWILIO_ISV_TOKEN_KEYRING = JSON.stringify({
    test: key.toString("base64"),
  });
  process.env.TWILIO_ISV_TOKEN_ACTIVE_KEY_ID = "test";
  process.env.MANAGED_SMS_PILOT_ENABLED = "true";
  process.env.ALLOW_LIVE_OUTBOUND = "true";
  const crypto = f.load("lib/messaging/isv/credentials.ts");
  const assignment = {
    id: f.id(50),
    owner_id: owner,
    business_id: f.id(51),
    account_sid: account,
    from_number: "+14075550199",
    messaging_service_sid: "MG" + "c".repeat(32),
    active: true,
    approved_purpose: "marketing",
  };
  f.tables.isv_sms_assignments = [assignment];
  f.tables.isv_provider_credentials = [
    {
      owner_id: owner,
      account_sid: account,
      envelope: crypto.sealCredential(
        "synthetic-token",
        { owner, accountSid: account },
        "test",
        key,
      ),
      revision: 1,
    },
  ];
  f.tables.isv_sms_dispatches = [];
  let claimed = 0,
    received = 0,
    rotateCalls = 0;
  db.rpc = async (name, p) => {
    if (name === "isv_claim_sms") {
      claimed++;
      return { data: claimed === 1, error: null };
    }
    if (name === "isv_receive_sms" || name === "isv_receive_preference") {
      received++;
      ok(p.p_owner === owner && p.p_assignment === assignment.id);
      return { data: true, error: null };
    }
    if (name === "isv_rotate_credential") {
      rotateCalls++;
      ok(p.p_owner === owner && p.p_account === account && p.p_revision === 1);
      return { data: true, error: null };
    }
    return { error: { message: "unsupported" } };
  };
  const service = f.load("lib/messaging/isv/service.ts");
  const carrierApproved = {
    registration_status: "approved",
    verification_source: "twilio_api",
    verified_at: new Date().toISOString(),
    number_associated: true,
    provider_evidence_reference: "synthetic approval evidence",
    messaging_enabled: true,
    approved_purpose: "marketing",
  };
  const approvedAssignment = { ...assignment, ...carrierApproved };
  f.tables.isv_sms_assignments[0] = approvedAssignment;
  assert.equal(await service.campaignSmsReadiness(owner), "ready");
  assert.equal(await service.campaignSmsReadiness("other"), "setup_required");
  approvedAssignment.approved_purpose = "service";
  assert.equal(await service.campaignSmsReadiness(owner), "setup_required");
  approvedAssignment.approved_purpose = "marketing";
  approvedAssignment.verified_at = "2026-01-01T00:00:00.000Z";
  assert.equal(await service.campaignSmsReadiness(owner), "setup_required");
  process.env.MANAGED_SMS_PILOT_ENABLED = "false";
  assert.equal(await service.campaignSmsReadiness(owner), "disabled");
  process.env.MANAGED_SMS_PILOT_ENABLED = "true";
  f.tables.isv_sms_assignments[0] = assignment;
  ok((await service.resolveCredential(owner, account)) === "synthetic-token");
  await rejects(() => service.resolveCredential("other", account));
  await rejects(() => service.resolveCredential(owner, otherAccount));
  ok(await service.rotateCredential(owner, account));
  ok(rotateCalls === 1);
  const originalRing = process.env.TWILIO_ISV_TOKEN_KEYRING;
  process.env.TWILIO_ISV_TOKEN_KEYRING = "{}";
  await rejects(() => service.resolveCredential(owner, account));
  process.env.TWILIO_ISV_TOKEN_KEYRING = originalRing;
  process.env.TWILIO_ISV_TOKEN_KEYRING = JSON.stringify({ test: "not-a-key" });
  await rejects(() => service.resolveCredential(owner, account));
  process.env.TWILIO_ISV_TOKEN_KEYRING = originalRing;
  const req = {
    ownerId: owner,
    contactId: f.contact.id,
    channel: "sms",
    to: "+15555550123",
    body: "Synthetic only",
    campaignId: f.id(1),
    recipientId: f.id(4),
    idempotencyKey: "synthetic-operation",
  };
  await rejects(() => service.prepareSms({ ...req, from: "+14075550999" }));
  ok(claimed === 0);
  process.env.ALLOW_LIVE_OUTBOUND = "false";
  await rejects(() => service.prepareSms(req));
  ok(claimed === 0);
  process.env.ALLOW_LIVE_OUTBOUND = "true";
  assignment.approved_purpose = "service";
  await assert.rejects(() => service.prepareSms(req), /marketing-approved sender/);
  ok(claimed === 0);
  assignment.approved_purpose = "unknown";
  await assert.rejects(() => service.prepareSms(req), /marketing-approved sender/);
  ok(claimed === 0);
  assignment.approved_purpose = "marketing";
  ok((await service.prepareSms(req)).assignment.account_sid === account);
  await rejects(() => service.prepareSms(req));
  const hook = f.load("lib/messaging/isv/webhook.ts"),
    url = "https://preview.example.test/api/webhooks/twilio/sms";
  process.env.APP_BASE_URL = "https://preview.example.test";
  const fields = {
    AccountSid: account,
    MessageSid: "SM" + "d".repeat(32),
    From: "+15555550123",
    To: assignment.from_number,
    Body: "STOP",
  };
  const signature = (raw, token = "synthetic-token") =>
    createHmac("sha1", token)
      .update(
        url +
          Object.keys(raw)
            .sort()
            .map((k) => k + raw[k])
            .join(""),
      )
      .digest("base64");
  const request = (raw, sig = signature(raw)) =>
    new Request(url, {
      method: "POST",
      body: new URLSearchParams(raw),
      headers: { "x-twilio-signature": sig },
    });
  ok((await hook.managedSmsWebhook(request(fields, "invalid"))).status === 403);
  ok(received === 0);
  ok(
    (
      await hook.managedSmsWebhook(
        request({ ...fields, AccountSid: otherAccount }),
      )
    ).status === 403,
  );
  ok(received === 0);
  ok((await hook.managedSmsWebhook(request(fields))).status === 200);
  ok(received === 1);
  ok(
    (await hook.managedSmsWebhook(request({ ...fields, Body: "HELP" })))
      .status === 200,
  );
  ok(received === 2);
  const previousFetch = global.fetch;
  const kinds = [];
  let reads = 0;
  global.fetch = async (url, options) => {
    reads++;
    assert.equal(options.method, "GET");
    return Response.json({ sid:String(url).split("/").pop().split(".")[0], account_sid:account,
      direction:"inbound", from:fields.From, to:fields.To, body:"START", date_created:new Date().toUTCString() });
  };
  const priorRpc = db.rpc;
  db.rpc = async (name,p) => {
    if (name === "isv_receive_sms" || name === "isv_receive_preference") kinds.push(p.p_kind);
    return priorRpc(name,p);
  };
  ok((await hook.managedSmsWebhook(request({...fields,MessageSid:"SM"+"e".repeat(32),Body:"Baja",OptOutType:"STOP"}))).status===200);
  ok((await hook.managedSmsWebhook(request({...fields,MessageSid:"SM"+"f".repeat(32),Body:"START",OptOutType:"START"}))).status===200);
  ok((await hook.managedSmsWebhook(request({...fields,Body:"UNSTOP"}))).status===200);
  ok((await hook.managedSmsWebhook(request({...fields,Body:"START now"}))).status===200);
  ok((await hook.managedSmsWebhook(request({...fields,Body:"UNSTOP",OptOutType:"STOP"}))).status===200);
  ok((await hook.managedSmsWebhook(request({...fields,Body:"REVOKE"}))).status===200);
  ok((await hook.managedSmsWebhook(request({...fields,Body:"START"},"bad"))).status===403);
  ok(kinds.join(",")==="stop,start,start,reply,stop,stop" && reads===2);
  global.fetch = previousFetch;
  db.rpc = priorRpc;
  ok(
    (
      await hook.managedSmsWebhook(
        new Request(url, {
          method: "POST",
          body:
            new URLSearchParams(fields).toString() + "&AccountSid=duplicate",
        }),
      )
    ).status === 400,
  );
  ok(
    (
      await hook.managedSmsWebhook(
        request({ ...fields, MessageSid: "invalid" }),
      )
    ).status === 400,
  );
  process.env.CUSTOMER_CARE_833_ACCOUNT_SID="AC"+"c".repeat(32);
  const customer = f.load("lib/messaging/isv/customer-care.ts").customerCareSender;
  const inbound = f.load("app/api/webhooks/twilio/customer-care/route.ts");
  const delivery = f.load("app/api/webhooks/twilio/customer-care/delivery/route.ts");
  const inboundUrl = "https://qa.example.test/api/webhooks/twilio/customer-care";
  const makeCallback = (target, payload, token = "synthetic-token") => {
    const signature = createHmac("sha1", token)
      .update(target + Object.keys(payload).sort().map((key) => key + payload[key]).join(""))
      .digest("base64");
    return new Request(target, {
      method: "POST",
      headers: { "x-twilio-signature": signature },
      body: new URLSearchParams(payload),
    });
  };
  const careFields = { ...fields, AccountSid: customer.accountSid, To: customer.number, Body: "Unsubscribe", OptOutType: "STOP" };
  const originalRpc = db.rpc;
  let scopedReceipts = 0;
  db.rpc = async (name, params) => {
    ok(params.p_owner === customer.ownerId && params.p_assignment === assignment.id);
    if (name === "isv_receive_sms" || name === "isv_receive_preference") ok(params.p_kind === "stop");
    else {
      ok(name === "isv_record_delivery");
      ok(params.p_status === "delivered" && params.p_sid === careFields.MessageSid);
    }
    scopedReceipts++;
    return { data: true, error: null };
  };
  ok((await inbound.POST(makeCallback(inboundUrl, careFields))).status === 503);
  process.env.VERCEL_ENV = "preview";
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://jojgdfpmaxvbhobjrsbm.supabase.co";
  process.env.CUSTOMER_CARE_833_ACCOUNT_SID = customer.accountSid;
  process.env.CUSTOMER_CARE_833_WEBHOOKS_ENABLED = "true";
  process.env.APP_BASE_URL = "https://qa.example.test";
  process.env.MANAGED_SMS_PILOT_ENABLED = "false";
  process.env.ALLOW_LIVE_OUTBOUND = "false";
  const scopedAssignment = { ...assignment, phone_sid:customer.phoneSid, messaging_service_sid:null, account_sid:customer.accountSid, owner_id: customer.ownerId, from_number: customer.number };
  f.tables.isv_sms_assignments = [{ ...scopedAssignment, owner_id: "other" }];
  f.tables.isv_provider_credentials.push({
    owner_id: customer.ownerId,
    account_sid: customer.accountSid,
    envelope: crypto.sealCredential("synthetic-token", { owner: customer.ownerId, accountSid: customer.accountSid }, "test", key),
  });
  ok((await inbound.POST(makeCallback(inboundUrl, careFields))).status === 403);
  f.tables.isv_sms_assignments = [scopedAssignment];
  ok((await inbound.POST(makeCallback(inboundUrl, { ...careFields, AccountSid: otherAccount }))).status === 403);
  ok((await inbound.POST(makeCallback(inboundUrl, fields))).status === 403);
  ok((await inbound.POST(makeCallback(inboundUrl, careFields, "wrong-token"))).status === 403);
  ok(scopedReceipts === 0);
  scopedAssignment.phone_sid="PN"+"1".repeat(32);ok((await inbound.POST(makeCallback(inboundUrl,careFields))).status===403);scopedAssignment.phone_sid=customer.phoneSid;
  scopedAssignment.messaging_service_sid="MG"+"1".repeat(32);ok((await inbound.POST(makeCallback(inboundUrl,careFields))).status===403);scopedAssignment.messaging_service_sid=null;
  ok((await inbound.POST(makeCallback(inboundUrl, careFields))).status === 200);
  const deliveryFields = { AccountSid: customer.accountSid, MessageSid: careFields.MessageSid, From: customer.number, MessageStatus: "delivered" };
  ok((await delivery.POST(makeCallback(inboundUrl + "/delivery", deliveryFields, "wrong-token"))).status === 403);
  ok((await delivery.POST(makeCallback(inboundUrl + "/delivery", { ...deliveryFields, From: fields.To }))).status === 403);
  ok((await delivery.POST(makeCallback(inboundUrl + "/delivery", deliveryFields))).status === 204);
  ok(scopedReceipts === 2);
  const history = f.load("app/api/contacts/[id]/customer-care/route.ts");
  const ownContactId = f.id(109);
  const otherContactId = f.id(110);
  f.tables.contacts.push(
    { id: ownContactId, owner_id: customer.ownerId, phone: careFields.From },
    { id: otherContactId, owner_id: "other", phone: careFields.From },
  );
  const message = {
    contact_id: ownContactId,
    owner_id: customer.ownerId,
    assignment_id: assignment.id,
    message_sid: careFields.MessageSid,
    account_sid: customer.accountSid,
    body: careFields.Body,
    kind: "stop",
  };
  f.tables.isv_inbound_messages = [message, { ...message, owner_id: "other" }];
  f.tables.communication_suppressions = [
    { owner_id: customer.ownerId, phone: careFields.From, channel: "sms" },
  ];
  const contactHistory = (id) => history.GET(
    new Request("https://qa.example.test"),
    { params: Promise.resolve({ id }) },
  );
  f.actor(null);
  ok((await contactHistory(ownContactId)).status === 401);
  f.actor("other");
  ok((await contactHistory(ownContactId)).status === 404);
  f.actor(customer.ownerId);
  ok((await contactHistory(otherContactId)).status === 404);
  const historyResult = await contactHistory(ownContactId);
  ok(historyResult.status === 200);
  const data = await historyResult.json();
  ok(data.optedOut && data.messages.length === 1 && data.messages[0].kind === "stop");
  const appointment = f.id(111);
  f.tables.calendar_events = [{
    id: appointment, owner_id: customer.ownerId, contact_id: ownContactId,
    starts_at: new Date(Date.now() + 86400000).toISOString(),
    metadata: { status: "scheduled", version: 1 },
  }];
  f.tables.communication_suppressions = [];
  f.tables.isv_sms_assignments = [Object.assign(scopedAssignment, {
    business_id: f.id(51), phone_sid: customer.phoneSid,
    messaging_service_sid: null, registration_kind: "toll_free",
    tollfree_verification_sid: "HH778d7e5e2b869c6212035c6ac543808c",
    approved_purpose: "service", registration_status: "approved",
    number_associated: true, messaging_enabled: true, verification_source: "twilio_api",
    verified_at: new Date().toISOString(),
  })];
  f.tables.isv_sms_consent = [{
    owner_id: customer.ownerId, business_id: scopedAssignment.business_id, contact_id: ownContactId,
    phone: careFields.From, tollfree_verification_sid: scopedAssignment.tollfree_verification_sid,
    purpose: "service", source: "verified_customer_care_confirmation",
    proof_reference: "synthetic confirmation", disclosure_version: "test",
    status: "granted", captured_at: new Date().toISOString(),
  }];
  f.tables.customer_care_sms_policy = [{
    owner_id: customer.ownerId, assignment_id: scopedAssignment.id, enabled: true,
    expires_at: new Date(Date.now() + 86400000).toISOString(),
    opening_month: new Date().toISOString().slice(0, 7) + "-01",
    account_sid: customer.accountSid, phone_sid: scopedAssignment.phone_sid, service_sid: scopedAssignment.messaging_service_sid,
  }];
  const context = { purpose: "appointment_reminder", contextId: appointment };
  const postHistory = (payload, origin = process.env.APP_BASE_URL) => history.POST(
    new Request(process.env.APP_BASE_URL, {
      method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify(payload),
    }),
    { params: Promise.resolve({ id: ownContactId }) },
  );
  ok(data.messages[0].unread === true);
  f.tables.customer_care_sms_reads = [];
  ok((await postHistory({ action: "read", messages: [careFields.MessageSid] })).status === 200);
  const readThread = await (await contactHistory(ownContactId)).json();
  ok(readThread.messages[0].unread === false);
  const previewMode = await postHistory({ action: "review", ...context });
  ok(previewMode.status === 200 && (await previewMode.json()).confirmation === null);
  ok((await postHistory({ action: "review", ...context }, "https://other.example.test")).status === 403);
  ok((await postHistory({ action: "review", ...context, purpose: "marketing" })).status === 400);
  ok((await postHistory({ action: "review", ...context, body: "Cold outreach" })).status === 400);
  const outboundEnv = {
    VERCEL_ENV: "production",
    NEXT_PUBLIC_SUPABASE_URL: "https://qlochlyyimulyzzrzyac.supabase.co",
    APP_BASE_URL: "https://www.myari.io",
    ALLOW_LIVE_OUTBOUND: "true",
    CUSTOMER_CARE_833_SEND_ENABLED: "true",
    CUSTOMER_CARE_833_REVIEW_SECRET: "synthetic-review-hmac-key-long-enough",
  };
  const savedEnv = Object.fromEntries(Object.keys(outboundEnv).map((key) => [key, process.env[key]]));
  Object.assign(process.env, outboundEnv);
  const savedFetch = global.fetch;
  let outboundCalls = 0;
  let allowReservation = false;
  global.fetch = async (target, init) => {
    // Reject every actual network request from the fixture.
    ok(target === `https://api.twilio.com/2010-04-01/Accounts/${customer.accountSid}/Messages.json`);
    ok(init.method === "POST" && init.body.get("From") === customer.number
      && init.body.get("To") === careFields.From && !init.body.has("MediaUrl") && !init.body.has("MessagingServiceSid"));
    outboundCalls++;
    return Response.json({ sid: "SM" + "9".repeat(32) });
  };
  db.rpc = async (name, args) => {
    ok(name === "customer_care_sms_reserve");
    if (!allowReservation) return { data: false, error: null };
    f.tables.isv_sms_dispatches.push({
      owner_id: args.p_owner, assignment_id: args.p_assignment, contact_id: args.p_contact,
      operation_key: args.p_key, created_at: new Date().toISOString(), state: "dispatching",
    });
    return { data: true, error: null };
  };
  try {
    // No appointment, inquiry or transaction is read for this scoped check-in.
    const testRequest = {action:"review",purpose:"internal_home_search_qa",contextId:ownContactId};
    ok((await postHistory(testRequest)).status===409);
    const testContact=f.tables.contacts.find(c=>c.id===ownContactId);
    const ownerMobile=f.load("lib/messaging/owner-sms/program").OWNER_SMS.phone;
    const originalPhone=testContact.phone;
    testContact.phone=ownerMobile;
    const testReview=f.load("lib/messaging/isv/customer-care-send").customerCareReview;
    const scoped={...testRequest,ownerId:customer.ownerId,contactId:ownContactId};
    const testPreview=await testReview(scoped);
    ok(testPreview.issue && testPreview.segments===1);
    const initialPolicy=f.tables.customer_care_sms_policy, previousAudit=f.tables.audit_logs;
    process.env.CUSTOMER_CARE_833_SEND_ENABLED="test_only";
    f.tables.customer_care_sms_policy=[{...initialPolicy[0],test_only:true,test_total_micros:5000000,cents_cap:500,
      test_payload_hash:testPreview.hash,test_operation_key:testPreview.operation,test_contact_id:ownContactId,
      evidence_reference:"owner-test:"+testPreview.hash,expires_at:new Date(Date.now()+800000).toISOString()}];
    f.tables.audit_logs=[];
    ok((await testReview(scoped)).issue);
    f.tables.audit_logs=[{id:f.id(696),owner_id:customer.ownerId,entity_id:ownContactId,entity_type:"customer_care_consent",
      action:"OWNER_SINGLE_SMS_AUTHORIZED",metadata:{payload:testPreview.hash,operation:testPreview.operation,
        verification:customer.verificationSid,phone:ownerMobile,scope:"one_internal_home_search"}}];
    ok(!(await testReview(scoped)).issue);
    testContact.dnc=true;ok((await testReview(scoped)).issue);testContact.dnc=false;
    f.tables.customer_care_sms_policy[0].test_only=false;ok((await testReview(scoped)).issue);
    f.tables.customer_care_sms_policy=initialPolicy;
    f.tables.audit_logs=previousAudit||[];testContact.phone=originalPhone;
    process.env.CUSTOMER_CARE_833_SEND_ENABLED="true";
    const checkIn = {action:"review", purpose:"agent_check_in", contextId:f.id(697)};
    const grant = f.tables.isv_sms_consent[0];
    const original = {...grant};
    const oldAudit = f.tables.audit_logs;
    const receipt = f.id(698);
    const meta = {phone:careFields.From, service:true, marketing:false, capturedAt:grant.captured_at,
      verificationSid:customer.verificationSid, disclosureVersion:grant.disclosure_version};
    const common = {owner_id:customer.ownerId,entity_id:ownContactId,entity_type:"customer_care_consent"};
    f.tables.audit_logs = [
      {...common,id:receipt,action:"CUSTOMER_CARE_EVIDENCE_RECORDED",metadata:meta},
      {...common,id:checkIn.contextId,action:"CUSTOMER_CARE_CONSENT_REVIEWED",
        metadata:{receiptId:receipt,decision:"approve",phone:careFields.From}},
    ];
    grant.id=checkIn.contextId;
    grant.proof_reference="customer-care-audit:"+grant.id;
    ok((await postHistory(checkIn)).status===409);
    meta.agentCheckIn=true;
    ok((await postHistory({...checkIn,contextId:f.id(699)})).status===409);
    const approvedCheckIn = await (await postHistory(checkIn)).json();
    ok(approvedCheckIn.confirmation && approvedCheckIn.body.includes("Reply STOP"));
    ok((await (await contactHistory(ownContactId)).json()).options.some(o=>o.purpose==="agent_check_in"));
    f.tables.audit_logs[0].owner_id="other";
    ok((await postHistory(checkIn)).status===409);
    f.tables.audit_logs[0].owner_id=customer.ownerId;
    grant.status="revoked";
    ok((await postHistory({...checkIn,action:"send",confirmation:approvedCheckIn.confirmation})).status===409);
    ok(outboundCalls===0);
    f.tables.isv_sms_consent=[original];
    f.tables.audit_logs=oldAudit || [];
    const result = await postHistory({ action: "review", ...context });
    const preview = await result.json();
    if (!preview.confirmation) throw Error(JSON.stringify(preview));
    ok(preview.body.includes("Reply STOP") && preview.recipient === careFields.From);
    ok(outboundCalls === 0);
    const confirm = { action: "send", ...context, confirmation: preview.confirmation };
    ok((await postHistory({ ...confirm, confirmation: "invalid" })).status === 409);
    ok((await postHistory(confirm)).status === 409 && outboundCalls === 0);
    f.tables.communication_suppressions.push({ owner_id: customer.ownerId, phone: careFields.From, channel: "sms" });
    allowReservation = true;
    ok((await postHistory(confirm)).status === 409 && outboundCalls === 0);
    f.tables.communication_suppressions = [];
    ok((await postHistory(confirm)).status === 200 && outboundCalls === 1);
    ok((await postHistory(confirm)).status === 409 && outboundCalls === 1);
    f.tables.isv_webhook_receipts = [{
      owner_id: customer.ownerId, event_sid: "SM" + "9".repeat(32), event_kind: "delivery:delivered",
    }];
    const sentThread = await (await contactHistory(ownContactId)).json();
    ok(sentThread.outbound.length === 1 && sentThread.outbound[0].status === "Delivered");
  } finally {
    global.fetch = savedFetch;
    for (const [key, value] of Object.entries(savedEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
  f.actor(owner);
  db.rpc = originalRpc;
  process.env.MANAGED_SMS_PILOT_ENABLED = "true";
  process.env.ALLOW_LIVE_OUTBOUND = "true";
  delete process.env.CUSTOMER_CARE_833_WEBHOOKS_ENABLED;
  delete process.env.CUSTOMER_CARE_833_ACCOUNT_SID;
  delete process.env.APP_BASE_URL;
  f.tables.isv_sms_assignments = [{ ...assignment, from_number: customer.number }];
  await assert.rejects(() => service.prepareSms(req), /reserved for Customer Care/);
  f.tables.isv_sms_assignments = [assignment];
  // Real provider-read verifier, mocked responses only; no provisioning endpoints.
  const verification = f.load("lib/messaging/isv/verify-assignment.ts");
  Object.assign(assignment, {
    brand_sid: "BN" + "1".repeat(32),
    campaign_sid: "QE" + "2".repeat(32),
    phone_sid: "PN" + "3".repeat(32),
  });
  f.tables.isv_sending_businesses = [
    {
      owner_id: owner,
      id: assignment.business_id,
      verified_at: new Date().toISOString(),
      customer_profile_sid: "BU" + "4".repeat(32),
    },
  ];
  const priorFetch = global.fetch;
  let providerMismatch = false,
    providerReads = 0;
  try {
    global.fetch = async (url, options) => {
      ok(options.method === "GET");
      providerReads++;
      const common = { account_sid: providerMismatch ? otherAccount : account };
      const body = url.includes("BrandRegistrations")
        ? {
            ...common,
            sid: assignment.brand_sid,
            status: "APPROVED",
            customer_profile_bundle_sid: "BU" + "4".repeat(32),
            mock: false,
          }
        : url.includes("Usa2p")
          ? {
              ...common,
              sid: assignment.campaign_sid,
              brand_registration_sid: assignment.brand_sid,
              messaging_service_sid: assignment.messaging_service_sid,
              campaign_status: "VERIFIED",
            }
          : {
              ...common,
              sid: assignment.phone_sid,
              service_sid: assignment.messaging_service_sid,
              phone_number: assignment.from_number,
              country_code: "US",
              capabilities: ["SMS"],
            };
      return new Response(JSON.stringify(body), { status: 200 });
    };
    ok((await verification.refreshSenderVerification(owner)).approved === true);
    ok(assignment.messaging_enabled === false);
    ok(assignment.verification_source === "twilio_api");
    providerMismatch = true;
    ok(
      (await verification.refreshSenderVerification(owner)).approved === false,
    );
    ok(assignment.registration_status === "pending");
    ok(providerReads === 6);
    global.fetch = async () => {
      throw Error("synthetic provider outage");
    };
    await rejects(() => verification.refreshSenderVerification(owner));
    ok(assignment.messaging_enabled === false);
  } finally {
    global.fetch = priorFetch;
  }
  Object.assign(assignment,{registration_status:"approved",verification_source:"unverified",verified_at:new Date().toISOString(),number_associated:true,provider_evidence_reference:"synthetic",messaging_enabled:true});
  ok((await service.registrationSnapshot(owner,true)).state==="pending");
  assignment.verification_source="twilio_api";
  ok((await service.registrationSnapshot(owner,false)).state!=="enabled");
  ok((await service.registrationSnapshot(owner,true)).state==="enabled");
  // Actual adapter; gate/service boundaries mocked, real provider fetch replaced, never network.
  const t = fixture();
  t.stubs["./send-authorization"] = { authorizeLiveOutbound: async () => [] };
  t.stubs["@/lib/messaging/isv/service"] = {
    prepareSms: async () => ({
      assignment,
      token: "synthetic-token",
      to: req.to,
      operation: "test",
    }),
    finishSms: async (...args) => outcomes.push(args),
  };
  let payloads = [],
    outcomes = [];
  const originalFetch = global.fetch;
  try {
    global.fetch = async (url, options) => {
      payloads.push({ url, options });
      return new Response(JSON.stringify({ sid: "SM" + "e".repeat(32) }), {
        status: 201,
      });
    };
    const adapter = t.load("lib/providers/twilio.ts").twilioProvider;
    let result = await adapter.send(req);
    ok(result.ok);
    ok(payloads.length === 1);
    ok(payloads[0].url.includes(account));
    ok(
      new URLSearchParams(payloads[0].options.body).get("From") ===
        assignment.from_number,
    );
    ok(
      new URLSearchParams(payloads[0].options.body).get(
        "MessagingServiceSid",
      ) === assignment.messaging_service_sid,
    );
    ok(outcomes[0][2] === "sent");
    global.fetch = async () => {
      throw Error("synthetic network error");
    };
    result = await adapter.send(req);
    ok(!result.ok && result.uncertain);
    ok(outcomes.at(-1)[2] === "unknown");
    t.stubs["./send-authorization"].authorizeLiveOutbound = async () => [
      "Paused",
    ];
    ok((await adapter.send(req)).status === "blocked");
  } finally {
    global.fetch = originalFetch;
    delete process.env.TWILIO_ISV_TOKEN_KEYRING;
    delete process.env.TWILIO_ISV_TOKEN_ACTIVE_KEY_ID;
    process.env.ALLOW_LIVE_OUTBOUND = "false";
    process.env.MANAGED_SMS_PILOT_ENABLED = "false";
  }
  await require("./isv/delivery.cjs")();
  await require("./isv/subscriber.cjs")();
  await require("./isv/provision.cjs")();
  await require("./isv/team.cjs")();
  console.log(
    JSON.stringify({
      result: "PASS",
      checks,
      scope:
        "Real service, crypto, webhook and adapter code; synthetic DB/RPC boundaries and mocked Twilio fetch; no carrier calls.",
    }),
  );
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});


