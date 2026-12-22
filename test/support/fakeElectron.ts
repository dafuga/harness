import type { ChildProcess } from 'node:child_process';
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	symlinkSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach } from 'vitest';
import { alive } from '../../output/built-factories/TestFactory/steps/prepare-env/electron-guard/host';

const app = (pidFile: string) => `const fs=require('node:fs');const [mode]=process.argv.slice(2);
fs.writeFileSync(${JSON.stringify(pidFile)},String(process.pid));console.error('Debugger listening on ws://fake');
if(mode==='pass')process.exit(0);if(mode==='fail')process.exit(3);
if(mode==='grow')globalThis.hold=Array.from({length:40},()=>Buffer.alloc(8<<20,1));
setInterval(()=>{},1000);`;

/** A project whose node_modules holds a fake Electron: this Node under Electron's path. */
export function useFakeElectron() {
	const fixture = { root: '', fake: '', started: [] as ChildProcess[] };
	beforeEach(() => {
		fixture.root = mkdtempSync(join(tmpdir(), 'electron-guard-'));
		mkdirSync(join(fixture.root, 'node_modules/electron/dist'), { recursive: true });
		fixture.fake = join(fixture.root, 'node_modules/electron/dist/electron');
		symlinkSync(process.execPath, fixture.fake);
		writeFileSync(join(fixture.root, 'app.js'), app(join(fixture.root, 'pid')));
	});
	afterEach(() => {
		for (const child of fixture.started.splice(0)) child.kill('SIGKILL');
		const pidFile = join(fixture.root, 'pid');
		if (existsSync(pidFile)) {
			const pid = Number(readFileSync(pidFile, 'utf8'));
			if (alive(pid)) process.kill(pid, 'SIGKILL');
		}
		rmSync(fixture.root, { recursive: true, force: true });
	});
	return fixture;
}
