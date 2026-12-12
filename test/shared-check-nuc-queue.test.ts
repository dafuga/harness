import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, expect } from 'vitest';

const proof = `
import { Database } from 'bun:sqlite';
import {join} from 'node:path';
import {mkdirSync,writeFileSync,readFileSync,statSync,symlinkSync,readdirSync} from 'node:fs';
import {checkGit} from './scripts/shared-checks/checkGit';
import {preflight} from './scripts/shared-checks/checkNucActivation';
const home=process.env.HOME,mode=process.argv[1];
const state=join(home,'.local/state/harness/shared-checks');
const repo=join(state,'linux-runtime');
mkdirSync(join(repo,'scripts/shared-checks'),{recursive:true});
writeFileSync(join(repo,'scripts/shared-checks/checkPrimaryShard.ts'),'mock');
checkGit(repo,['init','-q']);
checkGit(repo,['remote','add','origin','https://github.com/dafuga/harness.git']);
const file=join(state,'queue.sqlite'),latch=join(state,'worker.sqlite');
const db=new Database(file);
db.exec("CREATE TABLE requests(id TEXT PRIMARY KEY,request TEXT,result TEXT);");
const insert=db.prepare("INSERT INTO requests VALUES(?, '{}', ?)");
db.transaction(()=>{for(let i=0;i<286;i++)insert.run(String(i),'{}')})();
if(mode==='queued')insert.run('pending',null);
if(mode==='invalid')db.exec('ALTER TABLE requests RENAME TO unrelated');
db.close();
writeFileSync(join(state,'sibling'),'untouched');
if(mode==='link')symlinkSync(join(state,'sibling'),latch);
else if(mode!=='missing')writeFileSync(latch,'');
const before=readFileSync(file);
const meta=()=>[file,latch].filter(p=>mode!=='missing'||p!==latch).map(p=>{const s=statSync(p);return [s.ino,s.size,s.mtimeMs]});
const original=meta();
const competing=mode==='busy'?new Database(latch):null;
competing?.exec('BEGIN IMMEDIATE');
let entered=false,blocked=false,refused=false,detected=false;
try{
 preflight({home,state,repo,node:'dcnuc3',user:'harness',platform:'linux',arch:'x64',ci:false,tool:()=>true});
 const {withIdleQueue}=await import('./scripts/shared-checks/checkNucQueue');
 await withIdleQueue(state,async(check)=>{
 entered=true;
 const second=new Database(latch);
 try{second.exec('BEGIN IMMEDIATE')}catch(e){blocked=e.code==='SQLITE_BUSY'}finally{second.close()}
 if(mode==='arrival'){
 const submit=new Database(file);
 submit.exec("INSERT INTO requests VALUES('new','{}',NULL)");
 submit.close();
 try{check()}catch{detected=true;}
 }
 });
}catch{refused=true;}
competing?.close();
const preserved=readFileSync(file).equals(before)&&JSON.stringify(original)===JSON.stringify(meta());
if(mode==='idle'){
 const after=new Database(latch);
 after.exec('BEGIN IMMEDIATE');
 after.close();
}
console.log(JSON.stringify({entered,blocked,refused,preserved,detected,sibling:readFileSync(join(state,'sibling'),'utf8'),journals:readdirSync(state).filter(n=>n.includes('-journal'))}));
`;
test.each(['idle', 'busy', 'queued', 'invalid', 'link', 'missing', 'arrival'])(
	'MOCK dormant NUC queue %s',
	(mode) => {
		const home = mkdtempSync(join(tmpdir(), 'mock-queue-'));
		try {
			const output = execFileSync('bun', ['-e', proof, mode], {
				env: {
					HOME: home,
					PATH: process.env.PATH,
					GIT_ALLOW_PROTOCOL: 'file',
					GIT_CONFIG_NOSYSTEM: '1'
				},
				encoding: 'utf8',
				timeout: 5000
			});
			const result = JSON.parse(output);
			const allowed = mode === 'idle' || mode === 'arrival';
			expect(result.entered).toBe(allowed);
			expect(result).toMatchObject({
				blocked: allowed,
				refused: !allowed,
				detected: mode === 'arrival',
				sibling: 'untouched',
				journals: []
			});
			if (mode !== 'arrival') expect(result.preserved).toBe(true);
		} finally {
			rmSync(home, { recursive: true, force: true });
		}
	}
);
