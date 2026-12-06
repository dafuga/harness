import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, test } from 'vitest';
import { checkEnvironment } from '../scripts/shared-checks/checkScheduling';

function runCrashReapProbe(id: string, release: boolean) {
	const dir = mkdtempSync(join(tmpdir(), 'harness-slot-reap-'));
	try {
		const queuePath = resolve('scripts/shared-checks/checkQueue.ts');
		const childCode = `
			import { CheckQueue } from ${JSON.stringify(queuePath)};
			const q = new CheckQueue(${JSON.stringify(dir)});
			q.add({ id: ${JSON.stringify(id)}, repo: '/tmp/r', commit: 'a'.repeat(40), release: ${release}, priority: 'urgent' });
			q.claimNext(() => true);
			process.kill(process.pid, 'SIGKILL');
		`;
		const probeScript = `
			import { spawnSync } from 'node:child_process';
			import { CheckQueue } from ${JSON.stringify(queuePath)};
			spawnSync('bun', ['-e', ${JSON.stringify(childCode)}]);
			const q = new CheckQueue(${JSON.stringify(dir)});
			const active = q.activeSlots();
			const pending = q.pending().map((r) => r.id);
			const claim = q.claimNext(() => true);
			const activeAfter = q.activeSlots();
			console.log(JSON.stringify({ active, pending, claimed: claim?.batch.map((r) => r.id), activeAfter }));
			if (claim) q.releaseSlot(claim.runId, claim.locks);
			q.close();
		`;
		const out = spawnSync('bun', ['-e', probeScript], { encoding: 'utf8', timeout: 15_000 });
		expect(out.status).toBe(0);
		return JSON.parse(out.stdout);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

test('checkEnvironment prepends /usr/sbin:/usr/bin:/sbin when missing so system probes like lsof resolve', () => {
	expect(
		checkEnvironment({ PATH: '/opt/homebrew/bin:/bin', HOME: '/tmp/h', SECRET_TOKEN: 'hidden' })
	).toEqual({
		PATH: '/usr/sbin:/usr/bin:/sbin:/opt/homebrew/bin:/bin',
		HOME: '/tmp/h'
	});
	expect(checkEnvironment({ PATH: '/opt/homebrew/bin:/usr/bin:/bin' }).PATH).toBe(
		'/usr/sbin:/sbin:/opt/homebrew/bin:/usr/bin:/bin'
	);
	expect(checkEnvironment({ PATH: '/usr/sbin:/usr/bin:/sbin:/opt/homebrew/bin' }).PATH).toBe(
		'/usr/sbin:/usr/bin:/sbin:/opt/homebrew/bin'
	);
	expect(checkEnvironment({}).PATH).toBe('/usr/sbin:/usr/bin:/sbin');
	if (process.platform === 'darwin') {
		const env = checkEnvironment({ PATH: '/opt/homebrew/bin:/bin' });
		const probe = spawnSync('lsof', ['-v'], { env, encoding: 'utf8' });
		expect(probe.error).toBeUndefined();
	}
});

test('reaps crashed 1-slot and 2-slot --release owners so subsequent requests can claim slots', () => {
	expect(runCrashReapProbe('dead-req', false)).toEqual({
		active: 0,
		pending: ['dead-req'],
		claimed: ['dead-req'],
		activeAfter: 1
	});
	expect(runCrashReapProbe('dead-release', true)).toEqual({
		active: 0,
		pending: ['dead-release'],
		claimed: ['dead-release'],
		activeAfter: 2
	});
});
