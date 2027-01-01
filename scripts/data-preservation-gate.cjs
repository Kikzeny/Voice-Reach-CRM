// Conservative, offline migration review guard. It never connects to a database.
const { execFileSync } = require('node:child_process');
const migration = /^supabase\/migrations\/[^/]+\.sql$/i;
const patterns = [
  ['DELETE', /\b(?:delete\s+from|then\s+delete)\b/i],
  ['TRUNCATE', /\btruncate\b/i],
  ['DROP persistent data', /\b(?:drop\s+(?:table|schema|database|column|owned|materialized\s+view)|alter\s+table\b[^;]*\bdrop)\b/i],
  ['cascade', /\b(?:on\s+delete\s+cascade|drop\s+[^;]*\bcascade)\b/i],
  ['storage mutation', /\b(?:delete\s+from|update|truncate(?:\s+table)?)\s+(?:only\s+)?(?:"storage"|storage)\s*\./i],
];
// PostgreSQL supports nested block comments. Replace the whole comment with
// whitespace; otherwise words after an inner */ can separate actual SQL keywords.
// This is conservative lexical review, not a SQL parser. Quoted/dollar-quoted
// bodies remain in scope; ALTER TABLE DROP (including constraints/defaults)
// intentionally requires review even when the particular operation is benign.
function stripComments(sql) {
  let flat = '', depth = 0, i = 0, quote = '', escapedString = false, quotedMarker = false;
  while (i < sql.length) {
    if (quote) {
      if (sql.startsWith('--', i) || sql.startsWith('/*', i)) quotedMarker = true;
      const char = sql[i++];
      flat += char;
      if (char === '\\' && escapedString && i < sql.length) {
        flat += sql[i++];
      } else if (char === quote) {
        // SQL's doubled quote escapes a quote without closing the string or identifier.
        if (sql[i] === quote) flat += sql[i++];
        else { quote = ''; escapedString = false; }
      }
    } else if (sql.startsWith('/*', i)) {
      if (depth === 0) flat += ' ';
      depth++; i += 2;
    } else if (depth > 0 && sql.startsWith('*/', i)) {
      depth--; i += 2;
    } else if (depth > 0) {
      i++;
    } else if (sql.startsWith('--', i)) {
      flat += ' ';
      while (i < sql.length && sql[i] !== '\r' && sql[i] !== '\n') i++;
    } else {
      const char = sql[i];
      if (char === "'" || char === '"') {
        quote = char;
        escapedString = char === "'" && /(?:^|[^\w])e$/i.test(sql.slice(Math.max(0, i - 2), i));
      }
      flat += sql[i++];
    }
  }
  return { flat, ambiguous: depth !== 0 || Boolean(quote) || quotedMarker };
}
function findings(sql) {
  const { flat, ambiguous } = stripComments(sql);
  const labels = patterns.filter(([, pattern]) => pattern.test(flat)).map(([label]) => label);
  // Comment-looking text inside quoted dynamic SQL is not safely classifiable
  // by this scanner; require review rather than hiding a possible statement.
  if (ambiguous) labels.push('ambiguous quoted SQL or comment');
  return labels;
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
