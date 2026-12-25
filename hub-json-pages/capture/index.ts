// Writes index.md and index.json for a picture directory: bun index.ts <dir> <checkout>
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const [dir, root] = process.argv.slice(2) as [string, string];
const rows = readdirSync(dir + '/.mock').filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(dir + '/.mock/' + f, 'utf8'))).sort((a, b) => (a.page + a.state).localeCompare(b.page + b.state) || b.size - a.size);
const commit = execFileSync('git', ['-C', root, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
writeFileSync(dir + '/index.json', JSON.stringify({ commit, pictures: rows }, null, 2));
const groups = new Map<string, any[]>();
for (const r of rows) groups.set(r.page + '|' + r.state, [...(groups.get(r.page + '|' + r.state) ?? []), r]);
writeFileSync(dir + '/index.md', [`# Hub pictures`, '', `Commit ${commit}. Mock data only. ${rows.length} pictures.`, '', '| Page | State | Mock data | Desktop 1440 | Phone 390 |', '|---|---|---|---|---|', ...[...groups.values()].map((g) => `| ${g[0].page} | ${g[0].state} | ${g[0].data} | ${['1440', '390'].map((s) => g.find((r) => r.size === s)).map((r) => r ? `[${r.name}.png](${r.name}.png)` : 'missing').join(' | ')} |`), ''].join('\n'));
