import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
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
