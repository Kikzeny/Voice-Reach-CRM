const assert = require("node:assert/strict");
const { fixture } = require("./campaign-audit/harness.cjs");
(async () => {
  const f = fixture(),
    route = f.load("app/api/contacts/[id]/stage/route"),
    { typeForPipelineStage } = f.load("lib/contacts/pipeline"),
    { contactSegment, contactMarket } = f.load("lib/contacts/lifecycle");
  let checks = 0;
  const ok = (v) => {
    assert(v);
    checks++;
  };
  for (const type of [
    null,
    "",
    "Imported Contact",
    "Cold Lead",
    "Residential Lead",
    "Commercial Lead",
    "Active Residential Lead",
    "Commercial Past Client",
  ])
    for (const stage of ["cold-lead", "active-lead", "past-client"]) {
      const next = typeForPipelineStage(type, stage);
      ok(contactSegment(next) === stage);
      ok(contactMarket(next) === contactMarket(type));
    }
  const id = f.id(810),
    other = f.id(811);
  f.tables.contacts.push(
    {
      id,
      owner_id: f.owner,
      first_name: "Synthetic",
      phone: "+14075550101",
      type: null,
    },
    { id: other, owner_id: "other", type: "Commercial Lead" },
  );
  const req = (body, origin = "https://myari.test") =>
    new Request("https://myari.test/api/contacts/" + id + "/stage", {
      method: "PATCH",
      headers: { origin, "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  const call = (body, n = id, origin) =>
    route.PATCH(req(body, origin), { params: Promise.resolve({ id: n }) });
  f.actor(null);
  ok((await call({ stage: "active-lead", expectedType: null })).status === 401);
  f.actor(f.owner);
  ok(
    (
      await call(
        { stage: "active-lead", expectedType: null },
        id,
        "https://evil.test",
      )
    ).status === 403,
  );
  ok((await call({ stage: "invented", expectedType: null })).status === 400);
  ok(
    (
      await call(
        { stage: "active-lead", expectedType: "Commercial Lead" },
        other,
      )
    ).status === 409,
  );
  ok(f.tables.contacts[1].type === "Commercial Lead");
  const results = await Promise.all([
    call({ stage: "active-lead", expectedType: null }),
    call({ stage: "past-client", expectedType: null }),
  ]);
  ok(results.filter((r) => r.status === 200).length === 1);
  ok(results.filter((r) => r.status === 409).length === 1);
  ok(f.tables.contacts[0].type === "Active Lead");
  ok(f.calls.filter((c) => c.audit).length === 1);
  ok(f.calls.find((c) => c.audit).audit.ownerId === f.owner);
  ok(
    (await call({ stage: "past-client", expectedType: "Active Lead" }))
      .status === 200,
  );
  ok(f.tables.contacts[0].type === "Past Client");
  f.fail("contacts");
  ok(
    (await call({ stage: "cold-lead", expectedType: "Past Client" })).status ===
      503,
  );
  f.fail(null);
  ok(
    f.tables.campaign_recipients.length === 0 &&
      f.tables.outbound_messages.length === 0,
  );
  const { createContactPageHandler } = f.load("lib/contacts/page-handler");
  const handler = createContactPageHandler({
    requireOwnerId: async () => f.owner,
    readContacts: async () =>
      f.tables.contacts.filter((c) => c.owner_id === f.owner),
    loadCategories: async () => [],
  });
  const page = await handler(
    new Request(
      "https://myari.test/api/contacts/page?view=pipeline&segment=past-client&pageSize=20",
    ),
  );
  const data = await page.json();
  ok(page.status === 200);
  ok(data.filtered === 1 && data.contacts[0].id === id);
  ok(data.contacts.every((c) => c.owner_id === f.owner));
  const { normalizedContactView } = f.load("lib/contacts/view-memory");
  ok(
    normalizedContactView("view=pipeline&segment=all").includes(
      "view=pipeline",
    ),
  );
  console.log(
    JSON.stringify({
      result: "PASS",
      checks,
      scope:
        "Actual route/service with synthetic auth and database. Lifecycle defaults, market preservation, CAS race, owner isolation, pagination, memory, no outbound.",
    }),
  );
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
