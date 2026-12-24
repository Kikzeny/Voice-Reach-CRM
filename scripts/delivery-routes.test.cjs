const { fixture } = require("./campaign-audit/harness.cjs");
const assert = require("node:assert/strict"),
  test = require("node:test"),
  crypto = require("node:crypto");
const saved = {};
for (const key of [
  "DELIVERY_EVIDENCE_ENABLED",
  "ALLOW_DELIVERY_RECONCILIATION",
  "TWILIO_AUTH_TOKEN",
  "APP_BASE_URL",
  "RESEND_WEBHOOK_SECRET",
  "VOICE_WEBHOOK_SECRET",
])
  saved[key] = process.env[key];
process.env.DELIVERY_EVIDENCE_ENABLED = "true";
process.env.ALLOW_DELIVERY_RECONCILIATION = "false";
process.env.TWILIO_AUTH_TOKEN = "synthetic-auth";
process.env.APP_BASE_URL = "https://qa.example.test";
process.env.RESEND_WEBHOOK_SECRET =
  "whsec_" + Buffer.from("synthetic-resend-secret").toString("base64");
process.env.VOICE_WEBHOOK_SECRET = "synthetic-voice-secret";
process.on("exit", () => {
  for (const [key, value] of Object.entries(saved))
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
});
function setup() {
  const f = fixture();
  f.tables.contacts.push(f.contact);
  f.tables.campaigns.push({
    id: f.id(1),
    owner_id: f.owner,
    name: "Owned campaign",
    status: "sending",
  });
  f.tables.campaign_steps.push({
    id: f.id(3),
    owner_id: f.owner,
    title: "Email follow-up",
  });
  f.tables.outbound_messages.push({
    id: f.id(100),
    owner_id: f.owner,
    logical_key: "one",
    provider: "twilio",
    channel: "sms",
    campaign_id: f.id(1),
    contact_id: f.contact.id,
    step_id: f.id(3),
    provider_message_id: "SMsynthetic123",
    created_at: "2026-10-22T10:00:00.000Z",
    body: "Authorized synthetic body",
    subject: null,
    submission_status: "accepted",
  });
  f.tables.outbound_messages.push({
    ...f.tables.outbound_messages[0],
    id: f.id(101),
    owner_id: "foreign",
    body: "Private foreign message",
    logical_key: "foreign",
    provider_message_id: "SMforeign123",
  });
  return f;
}
function twilio(raw) {
  const url = "https://qa.example.test/api/webhooks/delivery/twilio";
  const text =
    url +
    Object.keys(raw)
      .sort()
      .map((k) => k + raw[k])
      .join("");
  const signature = crypto
    .createHmac("sha1", "synthetic-auth")
    .update(text)
    .digest("base64");
  return new Request(url, {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      "x-twilio-signature": signature,
    },
    body: new URLSearchParams(raw),
  });
}
test("delivery list/detail API enforces owner filters and does not expose message text in index", async () => {
  const f = setup(),
    get = f.load("app/api/delivery/route.ts").GET;
  const result = await get(new Request("https://qa.example.test/api/delivery"));
  assert.equal(result.status, 200);
  const json = await result.json();
  assert.equal(json.total, 1);
  assert.equal(json.records[0].body, undefined);
  assert.ok(!JSON.stringify(json).includes("Private foreign"));
  const detail = await get(
    new Request(`https://qa.example.test/api/delivery?id=${f.id(100)}`),
  );
  assert.equal((await detail.json()).record.body, "Authorized synthetic body");
  assert.equal(
    (
      await get(
        new Request(`https://qa.example.test/api/delivery?id=${f.id(101)}`),
      )
    ).status,
    404,
  );
  assert.ok(
    f.calls.filter(
      (c) =>
        [
          "outbound_messages",
          "outbound_delivery_events",
          "provider_sync_runs",
        ].includes(c.table) && c.filter === "owner_id",
    ).length >= 3,
  );
});
test("delivery API fails safely on database failure and rejects invalid filters", async () => {
  const f = setup(),
    get = f.load("app/api/delivery/route.ts").GET;
  f.fail("outbound_delivery_events");
  const failed = await get(new Request("https://qa.example.test/api/delivery"));
  assert.equal(failed.status, 503);
  assert.ok(!JSON.stringify(await failed.json()).includes("private database"));
  assert.equal(
    (
      await get(
        new Request("https://qa.example.test/api/delivery?channel=bogus"),
      )
    ).status,
    400,
  );
  f.actor(null);
  assert.equal(
    (await get(new Request("https://qa.example.test/api/delivery"))).status,
    401,
  );
});
test("signed SMS receipts correlate by stored provider reference and are idempotent", async () => {
  const f = setup(),
    handle = f.load("lib/delivery/webhook.ts").processDeliveryWebhook;
  const raw = {
    MessageSid: "SMsynthetic123",
    MessageStatus: "delivered",
    campaignId: "foreign",
  };
  assert.equal((await handle(twilio(raw), "twilio")).status, 200);
  assert.equal((await handle(twilio(raw), "twilio")).status, 200);
  assert.equal(f.tables.outbound_delivery_events.length, 1);
  assert.equal(f.tables.outbound_delivery_events[0].owner_id, f.owner);
  assert.equal(f.tables.outbound_delivery_events[0].occurred_at, null);
  const get = f.load("app/api/delivery/route.ts").GET;
  const data = await (
    await get(new Request("https://qa.example.test/api/delivery"))
  ).json();
  assert.equal(data.metrics.delivered, 1);
  assert.equal(data.records[0].deliveredAt, null);
  assert.equal(f.payloads.length, 0);
});
test("bad signatures, missing IDs, unknown status and unmatched references cannot create delivery", async () => {
  const f = setup(),
    handle = f.load("lib/delivery/webhook.ts").processDeliveryWebhook;
  const invalid = twilio({
    MessageSid: "SMsynthetic123",
    MessageStatus: "delivered",
  });
  invalid.headers.set("x-twilio-signature", "bad");
  assert.equal((await handle(invalid, "twilio")).status, 401);
  for (const raw of [
    { MessageStatus: "delivered" },
    { MessageSid: "SMsynthetic123", MessageStatus: "complete-ish" },
  ])
    assert.equal((await handle(twilio(raw), "twilio")).status, 200);
  assert.equal(
    (
      await handle(
        twilio({ MessageSid: "SMnotmapped999", MessageStatus: "delivered" }),
        "twilio",
      )
    ).status,
    503,
  );
  assert.equal(f.tables.outbound_delivery_events.length, 0);
});
test("native Resend signatures are timestamp bounded, body bound, and lifecycle-specific", async () => {
  const f = setup(),
    mod = f.load("lib/delivery/webhook.ts");
  f.tables.outbound_messages[0].provider = "resend";
  f.tables.outbound_messages[0].channel = "email";
  f.tables.outbound_messages[0].provider_message_id = "email-example-id";
  const body = JSON.stringify({
      type: "email.delivered",
      created_at: "2026-10-23T10:15:00Z",
      data: { email_id: "email-example-id" },
    }),
    timestamp = String(Math.floor(Date.now() / 1000));
  const id = "evt-synthetic";
  const sig = crypto
    .createHmac("sha256", Buffer.from("synthetic-resend-secret"))
    .update(`${id}.${timestamp}.${body}`)
    .digest("base64");
  const headers = new Headers({
    "content-type": "application/json",
    "svix-id": id,
    "svix-timestamp": timestamp,
    "svix-signature": `v1,${sig}`,
  });
  assert.equal(mod.verifyResendSignature(body, headers), true);
  assert.equal(mod.verifyResendSignature(body + " ", headers), false);
  assert.equal(
    mod.verifyResendSignature(body, headers, Date.now() + 3600000),
    false,
  );
  const request = () =>
    new Request("https://qa.example.test/api/webhooks/delivery/resend", {
      method: "POST",
      headers,
      body,
    });
  assert.equal(
    (await mod.processDeliveryWebhook(request(), "resend")).status,
    200,
  );
  assert.equal(
    (await mod.processDeliveryWebhook(request(), "resend")).status,
    200,
  );
  assert.equal(f.tables.outbound_delivery_events.length, 1);
  assert.equal(
    f.tables.outbound_delivery_events[0].occurred_at,
    "2026-10-23T10:15:00.000Z",
  );
});
test("compatibility callbacks cannot bypass provider authentication or correlated evidence even when the rollout flag is disabled", async () => {
  const f = setup();
  const post = f.load("app/api/webhooks/voice/route.ts").POST;
  const originalFlag = process.env.DELIVERY_EVIDENCE_ENABLED;
  const originalSecret = process.env.RESEND_WEBHOOK_SECRET;
  const stored = f.tables.outbound_messages[0];
  stored.provider = "resend";
  stored.channel = "email";
  stored.provider_message_id = "email-correlated";
  const raw = {
    type: "email.delivered",
    data: {
      email_id: "email-correlated",
      tags: { campaign_id: "foreign-campaign", recipient_id: "foreign-recipient" },
    },
  };
  const body = JSON.stringify(raw);
  const timestamp = String(Math.floor(Date.now() / 1000));
  const eventId = "email-compat-event";
  const signature = crypto.createHmac("sha256", Buffer.from("synthetic-resend-secret"))
    .update(`${eventId}.${timestamp}.${body}`).digest("base64");
  const resend = (signed) => new Request(
    "https://qa.example.test/api/webhooks/voice?provider=resend&token=synthetic-voice-secret", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(signed ? { "svix-id": eventId, "svix-timestamp": timestamp, "svix-signature": `v1,${signature}` } : {}),
      },
      body,
    });
  const voice = (token) => new Request(
    `https://qa.example.test/api/webhooks/voice?provider=slybroadcast&token=${token}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ sessionid: "1234567890", status: "delivered", extref: "foreign:recipient" }),
    });
  try {
    process.env.DELIVERY_EVIDENCE_ENABLED = "false";
    assert.equal((await post(resend(false))).status, 401);
    assert.equal((await post(resend(true))).status, 503);
    assert.equal((await post(voice("incorrect"))).status, 401);
    assert.equal((await post(voice("synthetic-voice-secret"))).status, 503);
    assert.equal(f.tables.provider_webhooks.length, 0);
    assert.equal(f.engagement.length, 0);
    process.env.DELIVERY_EVIDENCE_ENABLED = "true";
    assert.equal((await post(resend(false))).status, 401);
    stored.channel = "voicemail";
    assert.equal((await post(resend(true))).status, 503);
    stored.channel = "email";
    assert.equal((await post(resend(true))).status, 200);
    assert.equal((await post(resend(true))).status, 200);
    assert.equal(f.tables.outbound_delivery_events.length, 1);
    assert.equal(f.tables.outbound_delivery_events[0].owner_id, f.owner);
    assert.equal(f.engagement.length, 1);
    assert.equal(f.engagement[0].ownerId, f.owner);
    assert.equal(f.engagement[0].campaignId, f.id(1));
    process.env.RESEND_WEBHOOK_SECRET = "whsec_!!!";
    const emptySignature = crypto.createHmac("sha256", Buffer.alloc(0))
      .update(`${eventId}.${timestamp}.${body}`).digest("base64");
    const malformedSecretRequest = resend(true);
    malformedSecretRequest.headers.set("svix-signature", `v1,${emptySignature}`);
    assert.equal((await post(malformedSecretRequest)).status, 401);
    stored.provider = "slybroadcast";
    stored.provider_message_id = "1234567890";
    assert.equal((await post(voice("synthetic-voice-secret"))).status, 503);
    assert.equal(f.tables.outbound_delivery_events.length, 1);
    assert.equal(f.payloads.length, 0);
  } finally {
    process.env.DELIVERY_EVIDENCE_ENABLED = originalFlag;
    process.env.RESEND_WEBHOOK_SECRET = originalSecret;
  }
});
test("voicemail requires authentication and never treats ambiguous completed disposition as delivered", async () => {
  const f = setup(),
    handle = f.load("lib/delivery/webhook.ts").processDeliveryWebhook;
  const request = (token) =>
    new Request(
      `https://qa.example.test/api/webhooks/delivery/slybroadcast?token=${token}`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          sessionid: "SMsynthetic123",
          status: "completed",
        }),
      },
    );
  assert.equal((await handle(request("bad"), "slybroadcast")).status, 401);
  assert.equal(
    (await handle(request("synthetic-voice-secret"), "slybroadcast")).status,
    200,
  );
  assert.equal(f.tables.outbound_delivery_events.length, 0);
});
test("documented Slybroadcast raw dispositions return exact OK only after authenticated correlation and persistence", async () => {
  const f = setup();
  const mod = f.load("app/api/webhooks/delivery/[provider]/route.ts");
  const compat = f.load("app/api/webhooks/voice/route.ts");
  const session = "1234567890";
  const failureSession = "1234567891";
  f.tables.outbound_messages[0].provider = "slybroadcast";
  f.tables.outbound_messages[0].channel = "voicemail";
  f.tables.outbound_messages[0].provider_message_id = session;
  f.tables.outbound_messages.push({
    ...f.tables.outbound_messages[0],
    id: f.id(102),
    logical_key: "second",
    provider_message_id: failureSession,
  });
  const body = (reference = session, status = "OK", reason = "") =>
    '"' + reference + '"|"5550100000"|"' + status + '"|"' + reason + '"|"2026-12-22 11:15:00"|"synthetic-carrier"';
  const request = (payload, token = "synthetic-voice-secret", legacy = false) =>
    new Request(
      "https://qa.example.test/api/webhooks/" + (legacy ? "voice?provider=slybroadcast&" : "delivery/slybroadcast?") + "token=" + token,
      { method: "POST", headers: { "content-type": "text/plain" }, body: payload },
    );
  const post = (payload, token) =>
    mod.POST(request(payload, token), { params: Promise.resolve({ provider: "slybroadcast" }) });
  assert.equal((await post(body(), "bad")).status, 401);
  const originalSecret = process.env.VOICE_WEBHOOK_SECRET;
  const originalGate = process.env.DELIVERY_EVIDENCE_ENABLED;
  try {
    delete process.env.VOICE_WEBHOOK_SECRET;
    assert.equal((await post(body())).status, 401);
    process.env.VOICE_WEBHOOK_SECRET = originalSecret;
    process.env.DELIVERY_EVIDENCE_ENABLED = "false";
    assert.equal((await post(body())).status, 503);
  } finally {
    process.env.VOICE_WEBHOOK_SECRET = originalSecret;
    process.env.DELIVERY_EVIDENCE_ENABLED = originalGate;
  }
  assert.equal((await post(body(session, "completed"))).status, 400);
  assert.equal((await post(body().replace('"5550100000"', '5550100000'))).status, 400);
  assert.equal((await post(body("1234567899"))).status, 503);
  assert.equal(f.tables.outbound_delivery_events.length, 0);
  f.fail("outbound_delivery_events");
  const failed = await post(body());
  assert.equal(failed.status, 503);
  assert.notEqual(await failed.text(), "OK");
  f.fail(null);
  const accepted = await post(body());
  assert.equal(accepted.status, 200);
  assert.match(accepted.headers.get("content-type"), /^text\/plain/);
  assert.equal(await accepted.text(), "OK");
  const duplicate = await compat.POST(request(body(), undefined, true));
  assert.equal(duplicate.status, 200);
  assert.equal(await duplicate.text(), "OK");
  const failure = await post(body(failureSession, "Failure", "Synthetic failure"));
  assert.equal(failure.status, 200);
  assert.equal(await failure.text(), "OK");
  assert.deepEqual(f.tables.outbound_delivery_events.map(r => r.event_type), ["delivered", "failed"]);
  assert.ok(f.tables.outbound_delivery_events.every(r => r.owner_id === f.owner && r.occurred_at === null));
  assert.ok(!JSON.stringify(f.tables.outbound_delivery_events).includes("5550100000"));
  assert.ok(!JSON.stringify(f.tables.outbound_delivery_events).includes("Synthetic failure"));
  assert.equal(f.engagement.length, 2);
  assert.equal(f.payloads.length, 0);
});
test("complaint suppression is owner scoped and safely repeated on webhook replay", async () => {
  const f = setup(),
    handle = f.load("lib/delivery/webhook.ts").processDeliveryWebhook;
  f.tables.outbound_messages[0].provider = "resend";
  f.tables.outbound_messages[0].channel = "email";
  f.tables.contacts.push({
    ...f.contact,
    id: f.id(999),
    owner_id: "foreign",
    dnc: false,
  });
  const body = JSON.stringify({
      type: "email.complained",
      data: { email_id: "SMsynthetic123" },
    }),
    timestamp = String(Math.floor(Date.now() / 1000)),
    id = "complaint-synthetic";
  const signature = crypto
    .createHmac("sha256", Buffer.from("synthetic-resend-secret"))
    .update(`${id}.${timestamp}.${body}`)
    .digest("base64");
  const request = () =>
    new Request("https://qa.example.test/api/webhooks/delivery/resend", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "svix-id": id,
        "svix-timestamp": timestamp,
        "svix-signature": `v1,${signature}`,
      },
      body,
    });
  f.fail("contacts");
  assert.equal((await handle(request(), "resend")).status, 503);
  assert.equal(f.tables.outbound_delivery_events.length, 0);
  assert.equal(f.engagement.length, 0);
  f.fail(null);
  assert.equal((await handle(request(), "resend")).status, 200);
  assert.equal((await handle(request(), "resend")).status, 200);
  assert.equal(f.tables.contacts[0].dnc, true);
  assert.equal(f.tables.contacts[1].dnc, false);
  assert.equal(f.tables.outbound_delivery_events.length, 1);
  assert.equal(f.engagement.length, 1);
  assert.equal(f.payloads.length, 0);
});
test("submission tracking requires durable pre-submit evidence and records acceptance without inventing delivery", async () => {
  const f = setup(),
    store = f.load("lib/delivery/store.ts");
  const request = {
    ownerId: f.owner,
    contactId: f.contact.id,
    channel: "sms",
    campaignId: f.id(1),
    recipientId: f.id(2),
    body: "Synthetic test",
  };
  const id = await store.beginMessage(request, "twilio");
  await store.finishMessage(id, request, "twilio", {
    ok: true,
    status: "sent",
    providerMessageId: "SMqueuedexample",
    rawResponse: { status: "queued" },
  });
  assert.equal(f.tables.outbound_delivery_events.at(-1).event_type, "queued");
  assert.equal(
    f.tables.outbound_messages.find((m) => m.id === id).submission_status,
    "accepted",
  );
  f.fail("outbound_messages");
  await assert.rejects(() => store.beginMessage(request, "twilio"));
  assert.equal(f.payloads.length, 0);
});
test("reconciliation is disabled without explicit rollout authorization and never sends", async () => {
  const f = setup(),
    mod = f.load("lib/delivery/reconcile.ts");
  await assert.rejects(() => mod.reconcileChannel(f.owner, "sms"));
  assert.equal(f.tables.provider_sync_runs.length, 0);
  assert.equal(f.payloads.length, 0);
});
test("analytics, campaign details and preview use shared evidence instead of mutable recipient success flags", async () => {
  const f = setup();
  f.tables.outbound_delivery_events.push({
    id: f.id(200),
    owner_id: f.owner,
    message_id: f.id(100),
    provider: "twilio",
    event_key: "delivered",
    event_type: "delivered",
    source: "webhook",
    occurred_at: null,
    received_at: "2026-10-23T12:00:00Z",
  });
  const analytics = await (
    await f
      .load("app/api/analytics/route.ts")
      .GET(new Request("https://qa.example.test/api/analytics?range=all"))
  ).json();
  assert.equal(analytics.campaigns[0].deliveryRate, 100);
  f.tables.campaign_recipients.push({id:f.id(400),owner_id:f.owner,campaign_id:f.id(1),delivery_status:"queued",eligibility_status:"eligible",contacts:{id:f.id(999),owner_id:"foreign",first_name:"Private"}});
  const response=await f.load("app/api/campaigns/[campaignId]/route.ts").GET(new Request(`https://qa.example.test/api/campaigns/${f.id(1)}`),{params:Promise.resolve({campaignId:f.id(1)})});
  assert.equal(response.status,200);const details=await response.json();assert.equal(details.counts.sent,0);assert.equal(details.deliveryMetrics.delivered,1);assert.equal(details.recipients[0].contacts,null);

  const preview = await f
    .load("lib/campaigns/library-server.ts")
    .readPreview(f.owner, f.id(1));
  assert.equal(preview.deliveryMetrics.delivered, 1);
  assert.equal(preview.deliveryMetrics.sent, 0);
  assert.equal(analytics.kpis.find((k) => k.id === "delivery").value, "100.0%");
});

test("mocked reconciliation records real status-read evidence without submitting or resending", async () => {
  const f = setup();
  const originalFetch = global.fetch,
    enabled = process.env.ALLOW_DELIVERY_RECONCILIATION,
    sid = process.env.TWILIO_ACCOUNT_SID,
    token = process.env.TWILIO_AUTH_TOKEN;
  process.env.ALLOW_DELIVERY_RECONCILIATION = "true";
  process.env.TWILIO_ACCOUNT_SID = "ACsynthetic";
  process.env.TWILIO_AUTH_TOKEN = "synthetic-auth";
  const requests = [];
  global.fetch = async (url, init) => {
    requests.push({ url: String(url), method: init?.method ?? "GET" });
    return new Response(
      JSON.stringify({ status: "delivered", sid: "SMsynthetic123" }),
      { status: 200 },
    );
  };
  try {
    const result = await f
      .load("lib/delivery/reconcile.ts")
      .reconcileChannel(f.owner, "sms");
    assert.equal(result.checked, 1);
    assert.ok(result.succeededAt);
    assert.equal(f.tables.provider_sync_runs[0].owner_id, f.owner);
    assert.equal(f.tables.outbound_delivery_events[0].source, "reconciliation");
    assert.equal(f.tables.outbound_delivery_events[0].event_type, "delivered");
    assert.equal(requests.length, 1);
    assert.equal(requests[0].method, "GET");
    assert.ok(!requests[0].url.includes("SMforeign"));
    assert.equal(f.payloads.length, 0);
  } finally {
    global.fetch = originalFetch;
    for (const [key, value] of Object.entries({
      ALLOW_DELIVERY_RECONCILIATION: enabled,
      TWILIO_ACCOUNT_SID: sid,
      TWILIO_AUTH_TOKEN: token,
    }))
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
  }
});
test("rate limited reconciliation logs only that channel as delayed and does not retry", async () => {
  const f = setup();
  f.tables.outbound_messages[0].provider = "resend";
  f.tables.outbound_messages[0].channel = "email";
  const originalFetch = global.fetch,
    enabled = process.env.ALLOW_DELIVERY_RECONCILIATION,
    key = process.env.RESEND_API_KEY;
  process.env.ALLOW_DELIVERY_RECONCILIATION = "true";
  process.env.RESEND_API_KEY = "synthetic-only";
  let calls = 0;
  global.fetch = async () => {
    calls++;
    return new Response("{}", { status: 429 });
  };
  try {
    const result = await f
      .load("lib/delivery/reconcile.ts")
      .reconcileChannel(f.owner, "email");
    assert.equal(result.errorCode, "delayed");
    assert.equal(result.succeededAt, null);
    assert.equal(calls, 1);
    assert.equal(f.tables.provider_sync_runs[0].channel, "email");
    assert.equal(f.tables.outbound_delivery_events.length, 0);
  } finally {
    global.fetch = originalFetch;
    for (const [name, value] of Object.entries({
      ALLOW_DELIVERY_RECONCILIATION: enabled,
      RESEND_API_KEY: key,
    }))
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
  }
});
test("live requests cannot silently fall back to simulation when a provider is missing", async () => {
  const f = setup(),
    keys = ["TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN", "TWILIO_FROM_NUMBER"],
    values = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
  for (const k of keys) delete process.env[k];
  try {
    const dispatch = f.load("lib/providers/registry.ts").dispatch;
    const result = await dispatch({
      channel: "sms",
      to: "+15555550123",
      body: "Synthetic test",
      campaignId: f.id(1),
      recipientId: f.id(2),
    });
    assert.equal(result.ok, false);
    assert.equal(result.status, "blocked");
    assert.equal(f.tables.outbound_messages.length, 2);
    assert.equal(f.payloads.length, 0);
  } finally {
    for (const [k, v] of Object.entries(values))
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
  }
});
test("reconciliation API requires authentication, explicit confirmation, and enabled rollout", async () => {
  const f = setup(),
    post = f.load("app/api/delivery/reconcile/route.ts").POST;
  const request = (confirm) =>
    new Request("https://qa.example.test/api/delivery/reconcile", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ channel: "sms", confirmReadOnly: confirm }),
    });
  assert.equal((await post(request(false))).status, 400);
  assert.equal((await post(request(true))).status, 503);
  f.actor(null);
  assert.equal((await post(request(true))).status, 401);
  assert.equal(f.tables.provider_sync_runs.length, 0);
  assert.equal(f.payloads.length, 0);
});

test("Slybroadcast accepts only a documented one-drop receipt and holds ambiguous outcomes without charging or retrying", async () => {
  const f = setup();
  const fields = {
    SLYBROADCAST_USERNAME: "synthetic-rvm-user",
    SLYBROADCAST_PASSWORD: "synthetic-rvm-password",
    SLYBROADCAST_CALLER_ID: "+1 (555) 555-0199",
    SLYBROADCAST_DISPO_URL: "",
  };
  const old = Object.fromEntries(Object.keys(fields).map(k => [k, process.env[k]]));
  const calls = [];
  let reply = "OK session_id=1234567890 number of phone=1";
  let httpStatus = 200;
  let transportFailure = false;
  f.stubs["@/lib/billing/internal/service"] = { internalPaidActivityIssue: async () => null };
  f.stubs["@/lib/billing/internal/execution"] = {
    internalProviderFetch: async (_url, init, contract) => {
      calls.push({ body: new URLSearchParams(init.body), signal: init.signal, contract });
      if (transportFailure) throw new Error("Synthetic transport timeout");
      return new Response(reply, { status: httpStatus });
    },
  };
  const request = {
    ownerId: f.owner,
    contactId: f.contact.id,
    channel: "voicemail",
    to: "+1 (555) 555-0123",
    audioUrl: "https://media.example.test/synthetic.wav",
    campaignId: f.id(1),
    recipientId: f.id(2),
    idempotencyKey: "synthetic-one-drop",
  };
  try {
    Object.assign(process.env, fields);
    const adapter = f.load("lib/providers/slybroadcast.ts").slybroadcastProvider;
    for (const to of ["555-555-0123 ext 4", "155555501234", "555-555-0199", "5555550123,5555550124"]) {
      const before = calls.length;
      const result = await adapter.send({ ...request, to });
      assert.equal(result.ok, false);
      assert.equal(result.status, "blocked");
      assert.equal(calls.length, before);
    }
    const accepted = await adapter.send(request);
    assert.equal(accepted.ok, true);
    assert.equal(accepted.status, "queued");
    assert.equal(accepted.providerMessageId, "1234567890");
    assert.equal(calls[0].body.get("c_phone"), "5555550123");
    assert.equal(calls[0].body.get("c_callerID"), "5555550199");
    assert.equal(calls[0].contract.units, 1);
    assert.equal(calls[0].contract.kind, "voicemail");
    assert.ok(calls[0].signal instanceof AbortSignal);
    for (const ambiguous of [
      "NOT OK session_id=1234567890 number of phone=1",
      "ERROR session_id=1234567890",
      "OK session_id=1234567890 number of phone=2",
      "OK session_id=1234567890 number of phone=10",
      "OK session_id=0 number of phone=1",
      "OK number of phone=1",
      "session id unknown",
      "OK session_id=1234567890 number of phone=1 unexpected text",
      "",
    ]) {
      reply = ambiguous;
      const result = await adapter.send(request);
      assert.equal(result.ok, false);
      assert.equal(result.status, "blocked");
      assert.equal(result.uncertain, true);
      assert.equal(result.providerMessageId, undefined);
      assert.equal(result.rawResponse, undefined);
    }
    reply = "OK session_id=1234567890 number of phone=1";
    httpStatus = 503;
    assert.equal((await adapter.send(request)).uncertain, true);
    httpStatus = 200;
    transportFailure = true;
    const timedOut = await adapter.send(request);
    assert.equal(timedOut.ok, false);
    assert.equal(timedOut.status, "blocked");
    assert.equal(timedOut.uncertain, true);
  
    const store = f.load("lib/delivery/store.ts");
    const messageId = await store.beginMessage(request, "slybroadcast");
    await store.finishMessage(messageId, request, "slybroadcast", timedOut);
    assert.equal(f.tables.outbound_messages.find(m => m.id === messageId).submission_status, "unknown");
    assert.equal(f.tables.outbound_delivery_events.at(-1).event_type, "submitted");
    f.tables.campaign_recipients.push({
      id: request.recipientId,
      owner_id: f.owner,
      delivery_status: timedOut.status,
    });
    const lock = f.load("lib/campaigns/recipient-delivery-lock.ts");
    assert.equal(await lock.claimRecipientForOutboundSend(request.recipientId, f.owner), false);
    assert.equal(f.payloads.length, 0);
  } finally {
    for (const [k, v] of Object.entries(old))
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
  }
});


test("email and voicemail providers block before transport when authenticated correlation is not configured", async () => {
  const f = setup();
  const fields = {
    RESEND_API_KEY: "synthetic-resend-key",
    RESEND_FROM_EMAIL: "example@example.test",
    SLYBROADCAST_USERNAME: "synthetic-rvm-user",
    SLYBROADCAST_PASSWORD: "synthetic-rvm-password",
    SLYBROADCAST_CALLER_ID: "+1 (555) 555-0199",
    SLYBROADCAST_DISPO_URL: "",
    DELIVERY_EVIDENCE_ENABLED: "true",
    RESEND_WEBHOOK_SECRET: "whsec_" + Buffer.from("synthetic-resend-secret").toString("base64"),
    VOICE_WEBHOOK_SECRET: "synthetic-voice-secret",
    APP_BASE_URL: "https://qa.example.test",
  };
  const old = Object.fromEntries(Object.keys(fields).map(k => [k, process.env[k]]));
  const calls = [];
  f.stubs["@/lib/billing/internal/service"] = { internalPaidActivityIssue: async () => null };
  f.stubs["@/lib/billing/internal/execution"] = {
    internalProviderFetch: async (url, init) => {
      calls.push({ url, body: init.body });
      return url.includes("resend")
        ? Response.json({ id: "synthetic-email-id" })
        : new Response("OK session_id=1234567890 number of phone=1");
    },
  };
  const request = {
    ownerId: f.owner,
    contactId: f.contact.id,
    campaignId: f.id(1),
    recipientId: f.id(2),
  };
  const emailRequest = { ...request, channel: "email", to: "jordan@example.test", body: "Synthetic test" };
  const voiceRequest = { ...request, channel: "voicemail", to: "+15555550123", audioUrl: "https://media.example.test/test.wav" };
  try {
    Object.assign(process.env, fields);
    const email = f.load("lib/providers/resend.ts").resendProvider;
    const voice = f.load("lib/providers/slybroadcast.ts").slybroadcastProvider;
    process.env.DELIVERY_EVIDENCE_ENABLED = "false";
    assert.equal((await email.send(emailRequest)).status, "blocked");
    assert.equal((await voice.send(voiceRequest)).status, "blocked");
    process.env.DELIVERY_EVIDENCE_ENABLED = "true";
    process.env.RESEND_WEBHOOK_SECRET = "whsec_!!!";
    assert.equal((await email.send(emailRequest)).status, "blocked");
    process.env.RESEND_WEBHOOK_SECRET = fields.RESEND_WEBHOOK_SECRET;
    process.env.VOICE_WEBHOOK_SECRET = "";
    assert.equal((await voice.send(voiceRequest)).status, "blocked");
    process.env.VOICE_WEBHOOK_SECRET = fields.VOICE_WEBHOOK_SECRET;
    for (const override of [
      "https://foreign.example.test/api/webhooks/delivery/slybroadcast",
      "http://qa.example.test/api/webhooks/delivery/slybroadcast",
      "https://user@qa.example.test/api/webhooks/delivery/slybroadcast",
      "https://qa.example.test/wrong-path",
      "https://qa.example.test/api/webhooks/voice?provider=resend",
      "https://qa.example.test/api/webhooks/delivery/slybroadcast#unsafe",
    ]) {
      process.env.SLYBROADCAST_DISPO_URL = override;
      assert.equal((await voice.send(voiceRequest)).status, "blocked");
    }
    assert.equal(calls.length, 0);
    assert.equal((await email.send(emailRequest)).ok, true);
    process.env.SLYBROADCAST_DISPO_URL = "https://qa.example.test/api/webhooks/voice?provider=slybroadcast&token=old&irrelevant=remove";
    assert.equal((await voice.send(voiceRequest)).ok, true);
    const compatibility = new URL(new URLSearchParams(calls[1].body).get("c_dispo_url"));
    assert.equal(compatibility.origin, fields.APP_BASE_URL);
    assert.equal(compatibility.searchParams.get("provider"), "slybroadcast");
    assert.equal(compatibility.searchParams.get("token"), fields.VOICE_WEBHOOK_SECRET);
    assert.equal(compatibility.searchParams.size, 2);
    process.env.SLYBROADCAST_DISPO_URL = "";
    assert.equal((await voice.send(voiceRequest)).ok, true);
    const canonical = new URL(new URLSearchParams(calls[2].body).get("c_dispo_url"));
    assert.equal(canonical.pathname, "/api/webhooks/delivery/slybroadcast");
    assert.equal(canonical.searchParams.get("token"), fields.VOICE_WEBHOOK_SECRET);
    assert.equal(canonical.searchParams.size, 1);
    assert.equal(calls.length, 3);
    assert.equal(f.payloads.length, 0);
  } finally {
    for (const [k, v] of Object.entries(old))
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
  }
});
