import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

// Read-only API client. No provider response is logged or written wholesale.
const hosts = new Set(['api.twilio.com', 'trusthub.twilio.com', 'messaging.twilio.com']);
export function client(username, password, fetcher = fetch) {
  return async function read(address) {
    const url = new URL(address);
    if (url.protocol !== 'https:' || !hosts.has(url.hostname) || url.port || url.username || url.password)
      throw new Error('Untrusted API URL blocked');
    const response = await fetcher(url, {
      method: 'GET', redirect: 'error', signal: AbortSignal.timeout(30000),
      headers: { Authorization: `Basic ${Buffer.from(`${username}:${password}`).toString('base64')}` },
    });
    if (!response.ok) throw new Error(`Twilio HTTP ${response.status}`);
    return response.json();
  };
}
export async function pages(read, start, key) {
  const rows = [], seen = new Set(); let address = start;
  while (address) {
    if (seen.has(address)) throw new Error('Pagination loop');
    seen.add(address);
    const body = await read(address);
    if (!Array.isArray(body[key])) throw new Error('Unexpected API collection');
    rows.push(...body[key]);
    const next = body.meta?.next_page_url ?? body.next_page_uri;
    address = next ? new URL(next, address).href : null;
  }
  return rows;
}
const pick = (row, keys) => Object.fromEntries(keys.filter(k => row[k] !== undefined).map(k => [k, row[k]]));
export async function inventory(read, parent) {
  const report = { generatedAt: new Date().toISOString(), parentAccountSid: parent, accounts: [], gaps: [],
    limitations: ['No deletion recommendation is authoritative without application dependency review.',
      'Policy SIDs do not alone establish primary/secondary/starter classification.',
      'Advanced Opt-Out settings, historical rejection feedback and actual recurring charges require Console/billing review.',
      'No messages, documents, tax IDs, auth tokens or representative contact details are exported.'] };
  async function attempt(label, run, fallback = []) {
    try { return await run(); } catch (e) { report.gaps.push({ resource: label, error: /^Twilio HTTP \d{3}$|^Unexpected API collection$|^Pagination loop$|^Untrusted API URL blocked$/.test(e.message) ? e.message : 'Request failed; inspect privately without logging credentials' }); return fallback; }
  }
  const accounts = await attempt('accounts', () => pages(read,
    `https://api.twilio.com/2010-04-01/Accounts.json?PageSize=1000`, 'accounts'));
  for (const account of accounts.filter(a => a.sid === parent || a.owner_account_sid === parent)) {
    const sid = account.sid;
    // Parent credentials may not authorize subaccount Trust Hub/Messaging reads. Never silently omit those gaps.
    const entry = { ...pick(account, ['sid', 'owner_account_sid', 'friendly_name', 'status', 'type']), profiles: [], brands: [], services: [], numbers: [] };
    report.accounts.push(entry);
    entry.numbers = (await attempt(`${sid}/numbers`, () => pages(read,
      `https://api.twilio.com/2010-04-01/Accounts/${sid}/IncomingPhoneNumbers.json?PageSize=1000`, 'incoming_phone_numbers')))
      .map(r => pick(r, ['sid', 'account_sid', 'phone_number', 'capabilities']));
    // Messaging/Trust Hub use credential account context, not an AccountSid query override.
    if (sid !== parent) { report.gaps.push({resource:sid,error:'Run separately with securely injected subaccount credentials for Trust Hub/Messaging inventory'}); continue; }
    const profiles = await attempt(`${sid}/profiles`, () => pages(read, 'https://trusthub.twilio.com/v1/CustomerProfiles?PageSize=1000', 'results'));
    for (const profile of profiles) {
      const p = { ...pick(profile, ['sid','account_sid','friendly_name','status','policy_sid']), assignments: [], businessInformation: [] };
      entry.profiles.push(p);
      p.assignments = (await attempt(`${profile.sid}/assignments`, () => pages(read,
        `https://trusthub.twilio.com/v1/CustomerProfiles/${profile.sid}/EntityAssignments?PageSize=1000`, 'results')))
        .map(r => pick(r,['sid','object_sid']));
      for (const a of p.assignments.filter(a => /^IT[0-9a-f]{32}$/i.test(a.object_sid ?? ''))) {
        await attempt(`${a.object_sid}/business_identity`, async () => {
          const user = await read(`https://trusthub.twilio.com/v1/EndUsers/${a.object_sid}`);
          if (user.type === 'customer_profile_business_information') p.businessInformation.push({sid:user.sid, account_sid:user.account_sid,
            ...pick(user.attributes ?? {}, ['business_name','business_identity','business_type','website_url'])});
        });
      }
    }
    entry.brands = (await attempt(`${sid}/brands`, () => pages(read, 'https://messaging.twilio.com/v1/a2p/BrandRegistrations?PageSize=1000','data')))
      .map(r => pick(r,['sid','account_sid','customer_profile_bundle_sid','a2p_profile_bundle_sid','status','brand_type','failure_reason']));
    const services = await attempt(`${sid}/services`, () => pages(read, 'https://messaging.twilio.com/v1/Services?PageSize=1000','services'));
    for (const service of services) {
      const s = { ...pick(service,['sid','account_sid','friendly_name','usecase']), campaigns:[], numbers:[] };
      entry.services.push(s);
      s.campaigns = (await attempt(`${service.sid}/campaigns`, () => pages(read,
        `https://messaging.twilio.com/v1/Services/${service.sid}/Compliance/Usa2p?PageSize=1000`, 'compliance')))
        .map(r => pick(r,['sid','account_sid','brand_registration_sid','messaging_service_sid','campaign_status','us_app_to_person_usecase','description','message_flow','message_samples','errors','opt_in_keywords','opt_out_keywords','help_keywords']));
      s.numbers = (await attempt(`${service.sid}/numbers`, () => pages(read,
        `https://messaging.twilio.com/v1/Services/${service.sid}/PhoneNumbers?PageSize=1000`, 'phone_numbers')))
        .map(r => pick(r,['sid','account_sid','phone_number','service_sid']));
    }
  }
  return report;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const username = process.env.TWILIO_API_KEY || sid;
  const password = process.env.TWILIO_API_SECRET || process.env.TWILIO_AUTH_TOKEN;
  if (!/^AC[0-9a-f]{32}$/i.test(sid ?? '') || !username || !password || Boolean(process.env.TWILIO_API_KEY) !== Boolean(process.env.TWILIO_API_SECRET)) {
    console.error('Missing secure Twilio credential binding. Do not paste credentials into chat.'); process.exitCode = 1;
  } else {
    const report = await inventory(client(username,password),sid);
    const output = process.argv[2] || 'twilio-inventory.sanitized.json';
    fs.writeFileSync(output, JSON.stringify(report,null,2)+'\n', {mode:0o600,flag:'wx'});
    console.log(`Read-only inventory written; gaps: ${report.gaps.length}. No provider resources modified.`);
    if (report.gaps.length) process.exitCode = 2;
  }
}
