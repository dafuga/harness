import { spawnSync } from 'node:child_process';
import { expect, test } from 'vitest';
import {
	remoteCheckScript,
	remoteCancelScript
} from '../../../src/commands/projects-sessions/tracker-command/trackerLandingRemoteScript';

test.each([remoteCheckScript, remoteCancelScript])(
	'retired remote shell never touches a checkout',
	(generate) => {
		const script = generate({
			id: 'fixture',
			repoName: 'harness',
			head: 'a'.repeat(40),
			tree: 'b'.repeat(40)
		});
		expect(script).not.toMatch(/git|rm |ssh|bun |kill|mkdir/);
		const run = spawnSync('/bin/sh', ['-c', script], { encoding: 'utf8' });
		expect(run.status).toBe(1);
		expect(run.stderr.trim()).toBe('retired: use harness test units');
	}
);
