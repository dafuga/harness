import { join } from 'node:path';
import { test } from 'vitest';
import { expect } from './verificationExpect';
import { runHarness } from './support/cli';
import { moduleStatusFixture } from './support/moduleStatusFixture';

test('both commands expose the same committed Harness and Harbor status', async () => {
	const f = await moduleStatusFixture();
	try {
		const args = [
			'--harness-root',
			f.harness,
			'--harbor-root',
			f.harbor,
			'--harness-queue',
			f.queues[0]
		];
		const harness = await runHarness(['modules', 'status', ...args, '--json'], f.harness);
		const tracker = await runHarness(['tracker', 'modules', ...args, '--json'], f.harness);
		const status = JSON.parse(harness.stdout);
		expect(JSON.parse(tracker.stdout).projects).toEqual(status.projects);
		expect(status.projects[0].main).toBe(f.harnessMain);
		expect(status.projects[1].main).toBe(f.harborMain);
		expect(status.projects[1].contracts.missing).toBe(1);
		const text = (await runHarness(['tracker', 'modules', ...args], f.harness)).stdout.trim();
		expect(text.split('\n')).toHaveLength(1);
		expect(text).toContain('Harness: 5 planned');
		expect(text).toContain('Harbor: 2 planned');
		const missing = await runHarness(
			['modules', 'status', ...args, '--harbor-root', join(f.harbor, 'absent'), '--json'],
			f.harness
		);
		expect(JSON.parse(missing.stdout).projects[1]).toMatchObject({ main: null, total: null });
	} finally {
		await f.dispose();
	}
}, 15000);
