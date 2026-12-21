import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { trackerManagedWorkerScript } from '../../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerManagedWorkerScript';
import { withTempDir } from '../../support/temporary';

test('trackerManagedWorkerScript unsets inherited META_API_KEY for Muse runs', () =>
	withTempDir('hnt-muse-env-', (root) => {
		const runDir = join(root, 'run');
		mkdirSync(runDir, { mode: 0o700 });
		const [script, harness, probe, out] = ['launch.sh', 'harness', 'muse-probe', 'env.json'].map(
			(name) => join(runDir, name)
		);
		writeFileSync(script, trackerManagedWorkerScript, { mode: 0o700 });
		writeFileSync(harness, '#!/bin/sh\nexit 0\n', { mode: 0o700 });
		writeFileSync(
			probe,
			`#!${process.execPath}\nrequire('node:fs').writeFileSync(${JSON.stringify(out)}, JSON.stringify({ hasMetaApiKey: 'META_API_KEY' in process.env }));\n`,
			{ mode: 0o700 }
		);
		execFileSync('/bin/sh', [script, runDir, 'tok123', probe], {
			env: {
				PATH: '/usr/bin:/bin',
				HARNESS_EXECUTABLE: harness,
				HARNESS_TRACKER_MAX_RUN_MINUTES: '5',
				HARNESS_TRACKER_MUSE: '1',
				META_API_KEY: 'synthetic-blocked-api-key'
			}
		});
		expect(JSON.parse(readFileSync(out, 'utf8'))).toEqual({ hasMetaApiKey: false });
	}));

test('trackerManagedWorkerScript isolates per-run TMPDIR on disk and deletes it on exit', () =>
	withTempDir('hnt-run-tmp-', (root) => {
		const runDir = join(root, 'run');
		const tmpBase = join(root, '.cache', 'harness-tmp');
		mkdirSync(runDir, { mode: 0o700 });
		const [script, harness, probe, out] = ['launch.sh', 'harness', 'tmp-probe', 'tmp.json'].map(
			(name) => join(runDir, name)
		);
		writeFileSync(script, trackerManagedWorkerScript, { mode: 0o700 });
		writeFileSync(harness, '#!/bin/sh\nexit 0\n', { mode: 0o700 });
		writeFileSync(
			probe,
			`#!${process.execPath}\nconst fs=require('node:fs'),path=require('node:path');\nfs.writeFileSync(path.join(process.env.TMPDIR,'scratch.txt'),'ok');\nfs.writeFileSync(${JSON.stringify(out)},JSON.stringify({tmpdir:process.env.TMPDIR,tmp:process.env.TMP,temp:process.env.TEMP,nodeCache:process.env.NODE_COMPILE_CACHE,pwCache:process.env.PWTEST_CACHE_DIR}));\n`,
			{ mode: 0o700 }
		);
		execFileSync('/bin/sh', [script, runDir, 'tok456', probe], {
			env: {
				PATH: '/usr/bin:/bin',
				HOME: root,
				TMPDIR: tmpBase,
				NODE_COMPILE_CACHE: join(tmpBase, 'node-compile-cache'),
				PWTEST_CACHE_DIR: join(tmpBase, 'playwright-transform-cache'),
				HARNESS_EXECUTABLE: harness,
				HARNESS_TRACKER_MAX_RUN_MINUTES: '5'
			}
		});
		const seen = JSON.parse(readFileSync(out, 'utf8'));
		expect(seen.tmpdir.startsWith(join(tmpBase, 'runs', 'run-'))).toBe(true);
		expect(seen.tmp).toBe(seen.tmpdir);
		expect(seen.temp).toBe(seen.tmpdir);
		expect(existsSync(seen.tmpdir)).toBe(false);
		expect(existsSync(seen.nodeCache)).toBe(true);
		expect(existsSync(seen.pwCache)).toBe(true);
	}));
