import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';

const proof = `
import { Database } from 'bun:sqlite';
import { join } from 'node:path';
import { writeFileSync,readFileSync,existsSync,mkdirSync,readdirSync } from 'node:fs';
import { checkGit } from './scripts/shared-checks/checkGit';
import { publisher } from './scripts/shared-checks/checkNucPublisher';
const home=process.env.HOME;
const state=join(home,'.local/state/harness/shared-checks');
const mode=process.argv[1];
mkdirSync(state,{recursive:true});
writeFileSync(join(state,'sibling'),'untouched');
const repo=join(home,'repo');
checkGit(home,['init','-q',repo]);
checkGit(repo,['remote','add','origin',mode==='trust'?'https://example.invalid/repo':'https://github.com/dafuga/harness.git']);
const marker=join(state,'linux-worker');
if(mode==='existing')writeFileSync(marker,'other');
if(mode==='conflict')writeFileSync(join(state,'exact-pull'),'');
const db=new Database(join(state,'worker.sqlite'));
if(mode==='busy')db.exec('BEGIN IMMEDIATE');
const stop=new AbortController();
const before=readdirSync(state);
let active,refused=false;
try{
 const work=publisher({home,repo,node:mode==='wrong'?'other':'harbor-mbp-2',platform:'darwin',ci:false},mode!=='dry',stop.signal);
 if(existsSync(marker))active=readFileSync(marker,'utf8');
 stop.abort();
 await work;
}catch{refused=true;}
const same=JSON.stringify(before)===JSON.stringify(readdirSync(state));
db.close();
console.log(JSON.stringify({active,refused,same,
sibling:readFileSync(join(state,'sibling'),'utf8'),after:existsSync(marker)?readFileSync(marker,'utf8'):null}));
`;
test.each(['dry', 'publish', 'busy', 'wrong', 'trust', 'conflict', 'existing'])(
	'MOCK MB2 queue marker %s',
	(mode) => {
		const home = mkdtempSync(join(tmpdir(), 'mock-mb2-'));
		try {
			const result = execFileSync('bun', ['-e', proof, mode], {
				env: {
					HOME: home,
					PATH: process.env.PATH,
					GIT_ALLOW_PROTOCOL: 'file',
					GIT_CONFIG_NOSYSTEM: '1'
				},
				encoding: 'utf8',
				timeout: 5000
			});
			const expected = mode === 'publish' ? 'dcnuc3\n' : undefined;
			const kept = mode === 'existing' ? 'other' : null;
			expect(JSON.parse(result.trim().split('\n').at(-1)!)).toEqual({
				active: kept ?? expected,
				refused: !['dry', 'publish'].includes(mode),
				same: true,
				sibling: 'untouched',
				after: kept
			});
		} finally {
			rmSync(home, { recursive: true, force: true });
		}
	}
);
