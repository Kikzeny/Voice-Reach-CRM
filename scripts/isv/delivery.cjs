const assert = require("node:assert/strict");
const { createHmac, randomBytes } = require("node:crypto");

// The fixture deliberately models multiple senders sharing an account even
// where the current deployment's unique account/owner constraints forbid it.
module.exports = async function deliveryRouting(f = require("../campaign-audit/harness.cjs").fixture()) {
  const db = f.stubs["@/lib/supabaseAdmin"].supabaseAdmin;
  const envKeys = ["TWILIO_ISV_TOKEN_KEYRING", "TWILIO_ISV_TOKEN_ACTIVE_KEY_ID", "MANAGED_SMS_PILOT_ENABLED", "MANAGED_SMS_WEBHOOKS_ENABLED", "APP_BASE_URL"];
  const prior = Object.fromEntries(envKeys.map(k => [k, process.env[k]]));
  try {
    const key = randomBytes(32), account = "AC" + "a".repeat(32), other = "AC" + "b".repeat(32);
    const token = "synthetic-shared-token", url = "https://delivery.example.test/api/webhooks/twilio/delivery";
    process.env.TWILIO_ISV_TOKEN_KEYRING = JSON.stringify({ test: key.toString("base64") });
    process.env.TWILIO_ISV_TOKEN_ACTIVE_KEY_ID = "test";
    process.env.MANAGED_SMS_PILOT_ENABLED = "true";
    process.env.MANAGED_SMS_WEBHOOKS_ENABLED = "false";
    process.env.APP_BASE_URL = "https://delivery.example.test";
    const crypto = f.load("lib/messaging/isv/credentials.ts");
    const hook = f.load("lib/messaging/isv/delivery-webhook.ts");
    const a = { id: f.id(1), owner_id:"tenant-a", account_sid:account, from_number:"+14075550101", messaging_service_sid:"MG"+"a".repeat(32), active:true };
    const b = { ...a, id:f.id(2), owner_id:"tenant-b", from_number:"+14075550102", messaging_service_sid:"MG"+"b".repeat(32) };
    const c = { ...a, id:f.id(3), owner_id:"tenant-c", account_sid:other, from_number:"+14075550103" };
    f.tables.isv_sms_assignments = [a,b,c];
    f.tables.isv_provider_credentials = [a,b,c].map(x => ({
      owner_id:x.owner_id, account_sid:x.account_sid,
      envelope:crypto.sealCredential(token,{owner:x.owner_id,accountSid:x.account_sid},"test",key)
    }));
    const sidA = "SM"+"a".repeat(32), sidB = "SM"+"b".repeat(32), early = "SM"+"e".repeat(32), to = "+15555550123";
    f.tables.isv_sms_dispatches = [
      {owner_id:a.owner_id, assignment_id:a.id, provider_sid:sidA, phone:to},
      {owner_id:b.owner_id, assignment_id:b.id, provider_sid:sidB, phone:to}
    ];
    const receipts = new Map(), holds = [];
    db.rpc = async (name,p) => {
      if (name === "isv_hold_unsubscribed") { holds.push(p); return {data:true,error:null}; }
      assert.equal(name,"isv_record_delivery");
      const k = p.p_sid+":"+p.p_status;
      if (receipts.has(k)) return {data:false,error:null};
      receipts.set(k,p); return {data:true,error:null};
    };
    const payload = (x,sid) => ({AccountSid:x.account_sid,MessageSid:sid,MessageStatus:"delivered",From:x.from_number,To:to,MessagingServiceSid:x.messaging_service_sid});
    const send = (p,signer=token) => {
      const sig = createHmac("sha1",signer).update(url+Object.keys(p).sort().map(k=>k+p[k]).join("")).digest("base64");
      return hook.managedDeliveryWebhook(new Request(url,{method:"POST",headers:{"x-twilio-signature":sig},body:new URLSearchParams(p)}));
    };
    const pa=payload(a,sidA), pb=payload(b,sidB);
    assert.equal((await send(pa,"wrong-token")).status,403);
    assert.equal((await send({...pa,AccountSid:other})).status,403);
    assert.equal((await send({...pa,From:b.from_number})).status,403);
    assert.equal((await send({...pa,MessagingServiceSid:b.messaging_service_sid})).status,403);
    assert.equal((await send({...pa,To:"+15555550124"})).status,403);
    assert.equal((await send({...pa,From:""})).status,400);
    assert.equal((await send(payload(b,sidA))).status,403);
    assert.equal((await send(payload(a,sidB))).status,403);
    assert.equal((await send({...payload(b,sidA),MessageStatus:"failed",ErrorCode:"21610"})).status,403);
    assert.equal(receipts.size,0); assert.equal(holds.length,0);
    assert.equal((await send(pa)).status,204);
    assert.equal(receipts.get(sidA+":delivered").p_owner,a.owner_id);
    assert.equal(receipts.get(sidA+":delivered").p_assignment,a.id);
    assert.equal((await send(pa)).status,204); assert.equal(receipts.size,1);
    assert.equal((await send(pb)).status,204);
    assert.equal(receipts.get(sidB+":delivered").p_owner,b.owner_id);
    assert.equal(receipts.get(sidB+":delivered").p_assignment,b.id);
    assert.equal((await send(payload(b,early))).status,204);
    assert.equal(receipts.get(early+":delivered").p_assignment,b.id);
    assert.equal((await send({...pb,MessageStatus:"failed",ErrorCode:"21610"})).status,204);
    assert.equal(holds.length,1); assert.equal(holds[0].p_owner,b.owner_id);
    f.tables.isv_sms_dispatches.push({...f.tables.isv_sms_dispatches[0]});
    assert.equal((await send(pa)).status,403);
    f.tables.isv_sms_dispatches.pop();
    f.tables.isv_sms_assignments.push({...a,id:f.id(9)});
    assert.equal((await send(pa)).status,403);
    f.tables.isv_sms_assignments.pop();
    process.env.MANAGED_SMS_PILOT_ENABLED="false";
    assert.equal((await send(pa)).status,503);
    assert.equal(receipts.size,4);
    console.log("PASS delivery routing: exact sender, signed identity, known SID/workspace, early receipt, duplicate, suppression and disabled gates");
  } finally {
    for (const k of envKeys) prior[k] === undefined ? delete process.env[k] : process.env[k]=prior[k];
  }
};
