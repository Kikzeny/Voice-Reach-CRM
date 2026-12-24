const assert = require("node:assert/strict");
const { fixture } = require("../campaign-audit/harness.cjs");
module.exports = async () => {
  const f = fixture(),
    { owner, id, tables } = f;
  const sid = (p) => p + "1".repeat(32),
    version = "a".repeat(64);
  Object.assign(process.env, {
    MANAGED_MESSAGING_SETUP_ENABLED: "true",
    MANAGED_MESSAGING_SETUP_OWNER_IDS: owner,
    MANAGED_SMS_REGISTRATION_ENABLED: "true",
    MANAGED_SMS_WEBHOOKS_ENABLED: "true",
    APP_BASE_URL: "https://fixture.invalid",
    TWILIO_ISV_TOKEN_KEYRING: JSON.stringify({
      test: require("crypto").randomBytes(32).toString("base64"),
    }),
    TWILIO_ISV_TOKEN_ACTIVE_KEY_ID: "test",
  });
  const b = id(5),
    input = {
      owner,
      business: b,
      version,
      account: sid("AC"),
      phone: sid("PN"),
      number: "+14075550199",
      service: sid("MG"),
      brand: sid("BN"),
      campaign: sid("QE"),
      token: "synthetic-only",
    };
  f.stubs["../setup-store"] = {
    readMessagingSetup: async () => ({
      setup: {
        channels: ["sms"],
        businessName: "Fixture Realty",
        privacyUrl: "https://example.test/privacy",
        termsUrl: "https://example.test/terms",
        useCase: "Customer service updates for existing customers only",
      },
      version,
    }),
  };
  tables.isv_sending_businesses = [
    {
      owner_id: owner,
      id: b,
      legal_name: "Fixture Realty",
      setup_version: version,
      verified_at: new Date().toISOString(),
      customer_profile_sid: sid("BU"),
    },
  ];
  tables.isv_sms_assignments = [];
  tables.isv_provider_credentials = [];
  const { bindAllocatedSender, syncPendingSender } = f.load(
    "lib/messaging/isv/provision",
  );
  const resource = {
    sid: input.service,
    use_inbound_webhook_on_number: false,
    account_sid: input.account,
  };
  const sender = {
    sid: input.phone,
    service_sid: input.service,
    phone_number: input.number,
    account_sid: input.account,
    country_code: "US",
    capabilities: ["SMS"],
  };
  const profile = {
    sid: input.brand,
    account_sid: input.account,
    customer_profile_bundle_sid: sid("BU"),
    status: "APPROVED",
  };
  const campaign = {
    sid: input.campaign,
    account_sid: input.account,
    brand_registration_sid: input.brand,
    messaging_service_sid: input.service,
    campaign_status: "PENDING",
    us_app_to_person_usecase: "CUSTOMER_CARE",
  };
  let writes = 0,
    registrations = 0;
  const previous = global.fetch;
  try {
    global.fetch = async (url, options) => {
      assert.equal(new URL(url).host, "messaging.twilio.com");
      if (options.method === "POST") {
        if (url.endsWith("/Compliance/Usa2p")) {
          registrations++;
          assert.equal(
            options.body.get("UsAppToPersonUsecase"),
            "CUSTOMER_CARE",
          );
          assert.equal(options.body.getAll("MessageSamples").length, 2);
          assert.equal(options.body.get("BrandRegistrationSid"), input.brand);
          return Response.json(campaign);
        }
        assert.ok(url.endsWith("/Services/" + input.service));
        writes++;
        Object.assign(resource, {
          inbound_request_url: options.body.get("InboundRequestUrl"),
          inbound_method: options.body.get("InboundMethod"),
          status_callback: options.body.get("StatusCallback"),
        });
      }
      return Response.json(
        url.includes("PhoneNumbers?")
          ? { phone_numbers: [sender] }
          : url.includes("PhoneNumbers/")
            ? sender
            : url.includes("BrandRegistrations")
              ? profile
              : url.includes("Usa2p")
                ? campaign
                : resource,
      );
    };
    resource.inbound_request_url = "https://other.invalid";
    await assert.rejects(() => bindAllocatedSender(input), /protected/);
    assert.equal(writes, 0);
    resource.inbound_request_url = null;
    assert.equal((await bindAllocatedSender(input)).approved, false);
    assert.equal(
      resource.inbound_request_url,
      "https://fixture.invalid/api/webhooks/twilio/sms",
    );
    assert.equal(
      resource.status_callback,
      "https://fixture.invalid/api/messaging/isv/delivery",
    );
    assert.equal(
      JSON.stringify(tables.isv_provider_credentials).includes(input.token),
      false,
    );
    await bindAllocatedSender(input);
    assert.equal(writes, 1);
    assert.equal(tables.isv_sms_assignments.length, 1);
    campaign.campaign_status = "VERIFIED";
    await syncPendingSender(owner);
    assert.equal(tables.isv_sms_assignments[0].registration_status, "approved");
    assert.equal(tables.isv_sms_assignments[0].messaging_enabled, false);
    const { registrationOffer, registerService } = f.load(
      "lib/messaging/isv/registration",
    );
    Object.assign(tables.isv_sms_assignments[0], {
      campaign_sid: null,
      registration_status: "required",
    });
    process.env.MANAGED_SMS_QUOTES = JSON.stringify({
      [owner]: {
        version,
        expires: "2099-01-01",
        registration: 2000000,
        monthly: 1000000,
        inbound: 12000,
        outbound: 12000,
        carrier: 3500,
        limit: 10000000,
      },
    });
    assert.equal(await registrationOffer(owner), null);
    process.env.MANAGED_SMS_CAMPAIGN_SUBMISSION_ENABLED = "true";
    const offer = await registrationOffer(owner);
    assert.ok(offer);
    await assert.rejects(() => registerService("other", offer.fingerprint));
    await assert.rejects(() => registerService(owner, "stale"));
    assert.equal(registrations, 0);
    await registerService(owner, offer.fingerprint);
    await assert.rejects(() => registerService(owner, offer.fingerprint));
    assert.equal(registrations, 1);
    assert.equal(writes, 1);
    assert.equal(tables.isv_sms_assignments[0].messaging_enabled, false);
    console.log(
      "PASS private allocation, encrypted binding, webhook preservation and pending to approved",
    );
  } finally {
    global.fetch = previous;
  }
};
