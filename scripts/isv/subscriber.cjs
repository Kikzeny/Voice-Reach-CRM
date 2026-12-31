const assert = require("node:assert/strict");
const { fixture } = require("../campaign-audit/harness.cjs");
module.exports = async function subscriber() {
  const f = fixture(),
    { owner, id, tables, stubs } = f;
  const contact = id(1),
    phone = "+14075550182",
    business = id(2),
    now = new Date().toISOString();
  process.env.MANAGED_MESSAGING_SETUP_ENABLED = "true";
  process.env.MANAGED_MESSAGING_SETUP_OWNER_IDS = owner;
  process.env.MANAGED_SMS_PILOT_ENABLED = "true";
  process.env.DELIVERY_EVIDENCE_ENABLED = "true";
  process.env.ALLOW_LIVE_OUTBOUND = "true";
  process.env.APP_BASE_URL = "https://fixture.invalid";
  const setup = {
    businessName: "Fixture Homes",
    agentName: "Test Agent",
    businessEmail: "qa@example.test",
    businessPhone: "+14075550187",
    website: "https://example.test",
    privacyUrl: "https://example.test/privacy",
    termsUrl: "https://example.test/terms",
    address: "Example Street",
    country: "US",
    businessType: "registered_business",
    channels: ["sms"],
    useCase: "Service updates for current customers only.",
    consentDescription:
      "Customers text the confirmation code from their phone.",
    consentAcknowledged: true,
  };
  const saved = await f
    .load("lib/messaging/setup-store")
    .saveMessagingSetup(owner, setup);
  const quote = {
    registration: 5000000,
    monthly: 1000000,
    carrier: 5000,
    inbound: 9000,
    outbound: 10000,
    limit: 10000000,
    expires: "2099-01-01",
    version: saved.version,
  };
  process.env.MANAGED_SMS_QUOTES = JSON.stringify({ [owner]: quote });
  let usage = 0;
  stubs["@/lib/supabaseAdmin"].supabaseAdmin.rpc = async (name) => {
    assert.equal(name, "isv_service_usage");
    return { data: usage, error: null };
  };
  const { smsQuote, publicProgram } = f.load("lib/messaging/isv/subscriber");
  assert.equal(smsQuote("other", saved.version), null);
  assert.equal(smsQuote(owner, "old"), null);
  assert.equal(
    smsQuote(
      owner,
      saved.version,
      JSON.stringify({ [owner]: { ...quote, carrier: -1 } }),
    ),
    null,
  );
  const a = {
    owner_id: owner,
    id: id(3),
    business_id: business,
    active: true,
    registration_kind: "a2p_10dlc",
    approved_purpose: "service",
    campaign_sid: "QEqa",
    messaging_service_sid: "MGqa",
    registration_status: "approved",
    number_associated: true,
    verification_source: "twilio_api",
    verified_at: now,
    provider_evidence_reference: "fixture",
    from_number: setup.businessPhone,
    messaging_enabled: true,
  };
  tables.contacts = [{ id: contact, owner_id: owner, phone }];
  tables.isv_sending_businesses = [
    {
      id: business,
      owner_id: owner,
      verified_at: now,
      setup_version: saved.version,
      legal_name: setup.businessName,
    },
  ];
  tables.isv_sms_assignments = [a];
  for (const name of [
    "isv_sms_consent",
    "isv_sms_suppressions",
    "communication_suppressions",
    "isv_inbound_messages",
    "isv_sms_dispatches",
    "isv_webhook_receipts",
  ])
    tables[name] = [];
  assert.equal((await publicProgram(business)).name, "Fixture Homes");
  assert.equal(await publicProgram(id(4)), null);
  a.approved_purpose = "marketing";
  assert.equal(await publicProgram(business), null);
  a.approved_purpose = "service";
  const prior = global.fetch;
  let attempts = 0;
  global.fetch = async () => {
    throw Error("External requests are forbidden");
  };
  stubs["@/lib/providers/twilio"] = {
    twilioProvider: {
      send: async (r) => {
        assert.equal(r.to, phone);
        assert.equal(
          r.body,
          "Fixture Homes: How can we help you today? Reply STOP to opt out or HELP for help.",
        );
        assert.equal(
          f.load("lib/messaging/isv/service-reply").replyEvidence(r).charge,
          15000,
        );
        attempts++;
        tables.isv_sms_dispatches.push({
          owner_id: owner,
          assignment_id: a.id,
          phone,
          contact_id: contact,
          operation_key: r.idempotencyKey,
          state: "sent",
          provider_sid: "SMfixture",
          service_body: r.body,
        });
        return { ok: true };
      },
    },
  };
  try {
    const { subscriberThread } = f.load("lib/messaging/isv/thread");
    const thread = async () => (await subscriberThread(owner, contact)).json();
    assert.equal((await subscriberThread("other", contact)).status, 404);
    assert.match((await thread()).subscriber.issue, /opt-in/);
    const grant = {
      id: id(5),
      owner_id: owner,
      phone,
      contact_id: contact,
      business_id: business,
      campaign_sid: a.campaign_sid,
      purpose: "service",
      source: "handset_service_v1",
      disclosure_version: "service-v1:" + saved.version,
      status: "granted",
      proof_reference: "inbound:fixture",
      captured_at: now,
    };
    tables.isv_sms_consent.push(grant);
    const data = await thread();
    assert.ok(data.subscriber.preview, data.subscriber.issue);
    const token = data.subscriber.preview.confirmation;
    usage = quote.limit;
    assert.equal((await subscriberThread(owner, contact, token)).status, 409);
    usage = 0;
    tables.contacts[0].dnc = true;
    assert.equal((await subscriberThread(owner, contact, token)).status, 409);
    tables.contacts[0].dnc = false;
    tables.communication_suppressions.push({
      owner_id: owner,
      phone,
      channel: "sms",
    });
    assert.equal((await subscriberThread(owner, contact, token)).status, 409);
    tables.communication_suppressions = [];
    grant.status = "revoked";
    assert.equal((await subscriberThread(owner, contact, token)).status, 409);
    grant.status = "granted";
    process.env.ALLOW_LIVE_OUTBOUND = "false";
    assert.equal((await subscriberThread(owner, contact, token)).status, 409);
    process.env.ALLOW_LIVE_OUTBOUND = "true";
    assert.equal(attempts, 0);
    assert.equal((await subscriberThread(owner, contact, token)).status, 200);
    assert.equal((await subscriberThread(owner, contact, token)).status, 409);
    assert.equal(attempts, 1);
    assert.equal((await thread()).outbound[0].status, "Submitted");
    tables.isv_webhook_receipts.push({
      owner_id: owner,
      account_sid: a.account_sid,
      event_sid: "SMfixture",
      event_kind: "delivery:delivered",
    });
    assert.equal((await thread()).outbound[0].status, "Delivered");
    tables.isv_inbound_messages.push({
      owner_id: owner,
      assignment_id: a.id,
      phone,
      contact_id: contact,
      kind: "reply",
      created_at: new Date(Date.parse(now) + 5000).toISOString(),
      message_sid: "SMreply",
      body: "Can you help?",
    });
    const response = (await thread()).subscriber;
    assert.equal(response.isReply, true);
    const message = "We can help with your account today.";
    const preview = await (
      await subscriberThread(owner, contact, undefined, message)
    ).json();
    assert.ok(preview.subscriber.preview.body.includes(message));
    assert.equal(
      (
        await subscriberThread(
          owner,
          contact,
          preview.subscriber.preview.confirmation,
          "Changed",
        )
      ).status,
      409,
    );
    assert.equal(
      (
        await subscriberThread(
          owner,
          contact,
          undefined,
          "Visit https://example.test",
        )
      ).status,
      400,
    );
    assert.equal(
      (await subscriberThread(owner, contact, undefined, "Buy now!")).status,
      400,
    );
    assert.equal(
      (await subscriberThread(owner, contact, undefined, "x".repeat(159)))
        .status,
      400,
    );
    assert.match(response.preview.body, /Thanks for your reply/);
    assert.equal((await subscriberThread(owner, contact, token)).status, 409);
    console.log(
      "PASS subscriber service journey (synthetic, zero provider requests)",
    );
  } finally {
    global.fetch = prior;
  }
};
