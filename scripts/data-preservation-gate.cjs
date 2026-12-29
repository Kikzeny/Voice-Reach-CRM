// Conservative, offline migration review guard. It never connects to a database.
const { execFileSync } = require('node:child_process');
const migration = /^supabase\/migrations\/[^/]+\.sql$/i;
const patterns = [
  ['DELETE', /\bdelete\s+from\b/i],
  ['TRUNCATE', /\btruncate\b/i],
  ['DROP persistent data', /\bdrop\s+(?:table|schema|database|column|owned|materialized\s+view)\b/i],
  ['cascade', /\b(?:on\s+delete\s+cascade|drop\s+[^;]*\bcascade)\b/i],
  ['storage mutation', /\b(?:delete\s+from|update|truncate(?:\s+table)?)\s+(?:"storage"|storage)\s*\./i],
];
function findings(sql) {
  // Keep quoted/dollar-quoted bodies in scope; false positives require review.
  // Replace comments with spaces so split keyword sequences are still recognized.
  const flat = sql.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/--[^\r\n]*/g, ' ');
  return patterns.filter(([, pattern]) => pattern.test(flat)).map(([label]) => label);
}
function inspectChanges(changes, load) {
  const errors = [];
  for (const [status, filename] of changes) {
    if (!migration.test(filename)) continue;
    if (status !== 'A') {
      errors.push(`${filename}: migration history must remain append-only (${status})`);
      continue;
    }
    for (const label of findings(load(filename))) errors.push(`${filename}: ${label} requires separate data-preservation review`);
  }
  return errors;
}
function run(base, head) {
  if (![base, head].every(s => /^[a-f0-9]{40}$/i.test(s || ''))) throw Error('Exact base and head commit SHAs required');
  const items = execFileSync('git', ['diff', '--name-status', '--no-renames', '-z', `${base}...${head}`], {encoding:'utf8'}).split('\0').filter(Boolean);
  if (items.length % 2) throw Error('Unexpected diff format');
  const changes = [];
  for(let i=0;i<items.length;i+=2) changes.push([items[i],items[i+1]]);
  const errors = inspectChanges(changes, filename => execFileSync('git', ['show', `${head}:${filename}`], {encoding:'utf8'}));
  if (errors.length) {
    console.error('DATA PRESERVATION REVIEW REQUIRED. No database action was taken.'); 
    for (const e of errors) console.error(e);
    process.exitCode=1;
  } else console.log('Migration review scan passed. This is not backup or restore evidence.');
}
module.exports={findings,inspectChanges};
if(require.main===module) run(process.argv[2],process.argv[3]);
