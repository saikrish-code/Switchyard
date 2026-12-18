// Writes docs/API.md from section 4 of docs/SPEC.md, so the API reference never drifts from the spec.
// Run: node scripts/gen-api-doc.mjs
import { readFileSync, writeFileSync } from 'node:fs';

const spec = readFileSync('docs/SPEC.md', 'utf8').replace(/\r\n/g, '\n');
const start = spec.indexOf('## 4. REST API');
const end = spec.indexOf('## 5. Evaluation algorithm');
if (start === -1 || end === -1) throw new Error('Section 4 not found in docs/SPEC.md');

const body = spec
  .slice(start, end)
  .replace('## 4. REST API', '# Switchyard API reference')
  .trimEnd();

const header =
  '> Generated from [SPEC.md](SPEC.md) section 4 by `node scripts/gen-api-doc.mjs`. Edit the spec, not this file.\n\n';
writeFileSync('docs/API.md', header + body + '\n');
console.log('Wrote docs/API.md');
