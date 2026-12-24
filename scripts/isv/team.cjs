const { fixture } = require("../campaign-audit/harness.cjs");
const assert = require("node:assert/strict");
module.exports = async () => {
  const f = fixture(),
    [founder, team] = f.load("lib/billing/internal/policy").INTERNAL_IDS;
  f.actor(team);
  Object.assign(process.env, {
    MANAGED_MESSAGING_SETUP_ENABLED: "true",
    MANAGED_MESSAGING_SETUP_OWNER_IDS: "",
    INTERNAL_ACCOUNT_ACCESS_ENABLED: "true",
    ALLOW_LIVE_OUTBOUND: "false",
  });
  f.stubs["@/lib/billing/read-subscription"] = {
    readSubscriptionStatus: async () => ({
      verified: true,
      status: "canceled",
    }),
  };
  f.stubs["@/lib/supabaseAdmin"].supabaseAdmin.rpc = async (name, p) => {
    assert.equal(name, "internal_account_status");
    assert.equal(p.p_owner, team);
    return {
      data: { enabled: true, monthlyBudgetMicros: 100000000, expiresAt: null },
      error: null,
    };
  };
  f.tables.isv_sms_assignments = [
    { owner_id: founder, active: true, from_number: "+14075550187" },
  ];
  f.tables.isv_sending_businesses = [];
  const api = f.load("app/api/messaging/setup/route.ts");
  const teamResponse = await (await api.GET()).json();
  assert.equal(teamResponse.allowance, 100000000);
  assert.equal(teamResponse.team, true);
  assert.equal(teamResponse.sendingEnabled, false);
  assert.equal(teamResponse.link, null);
  assert.equal(teamResponse.registration.number, null);
  assert.equal(teamResponse.offer, null);
  assert.equal(teamResponse.channels[0].state, "pending_verification");
  f.actor("unlisted");
  assert.equal((await api.GET()).status, 404);
  process.env.MANAGED_MESSAGING_SETUP_ENABLED = "false";
  f.actor(team);
  assert.equal((await api.GET()).status, 404);
  console.log(
    "PASS team entitlement, disabled spending, no inherited sender and workspace isolation",
  );
};
