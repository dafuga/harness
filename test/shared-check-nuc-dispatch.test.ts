import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import type * as Os from 'node:os';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test, vi } from 'vitest';

const state = vi.hoisted(() => ({ home: '' }));
vi.mock('node:os', async (original) => ({
	...(await original<typeof Os>()),
	homedir: () => state.home
}));

import { nucEnabled } from '../scripts/shared-checks/checkPrimaryDispatch';

const roots: string[] = [];
afterEach(() => {
	vi.unstubAllEnvs();
	while (roots.length) rmSync(roots.pop()!, { recursive: true, force: true });
});

function setup(node: string, linuxWorker = 'dcnuc3', extraMarker?: 'exact-worker' | 'exact-pull') {
	const root = mkdtempSync(join(tmpdir(), 'harness-nuc-dispatch-'));
	roots.push(root);
	state.home = root;
	mkdirSync(join(root, '.config/harness'), { recursive: true });
	writeFileSync(join(root, '.config/harness/tracker.json'), JSON.stringify({ node }));
	const queueHome = join(root, 'queue');
	mkdirSync(queueHome, { recursive: true });
	if (linuxWorker) writeFileSync(join(queueHome, 'linux-worker'), `${linuxWorker}\n`);
	if (extraMarker) writeFileSync(join(queueHome, extraMarker), '1\n');
	vi.stubEnv('GITHUB_ACTIONS', 'false');
	vi.stubEnv('TRACKER_RUN_ID', '42');
	return queueHome;
}

describe.skipIf(process.platform !== 'darwin')('nucEnabled Mac host allowlist', () => {
	test('allows Linux offload to dcnuc3 from both harbor-mbp-2 and daniel-primary-mbp', () => {
		expect(nucEnabled(setup('harbor-mbp-2'))).toBe(true);
		expect(nucEnabled(setup('daniel-primary-mbp'))).toBe(true);
	});

	test('refuses other nodes, missing marker, wrong worker, and conflicting dispatchers', () => {
		expect(nucEnabled(setup('dcnuc3'))).toBe(false);
		expect(nucEnabled(setup('daniel-primary-mbp', ''))).toBe(false);
		expect(nucEnabled(setup('daniel-primary-mbp', 'other'))).toBe(false);
		expect(nucEnabled(setup('daniel-primary-mbp', 'dcnuc3', 'exact-worker'))).toBe(false);
		expect(nucEnabled(setup('daniel-primary-mbp', 'dcnuc3', 'exact-pull'))).toBe(false);
	});
});

import { scheduleNative } from '../scripts/shared-checks/checkUnitCapacity';
test('NUC overlaps other workspaces with serial desktop only when there is room', async () => {
	const jobs = ['packages/desktop/test/a', 'test/b', 'packages/desktop/test/c'].map((id) => ({
		id,
		testFile: id,
		files: [id]
	}));
	for (const [platform, slots, expected] of [
		['linux', 3, [1, 2]],
		['linux', 1, [1]],
		['darwin', 3, [3]]
	] as const) {
		const caps: number[] = [];
		let active = 0,
			peak = 0;
		const rows = await scheduleNative(
			jobs,
			() => slots,
			async () => slots,
			async (batch, cap) => {
				caps.push(cap());
				peak = Math.max(peak, ++active);
				await Promise.resolve();
				active--;
				return batch.map(({ id }) => ({ id, elapsedMs: 0 }));
			},
			platform
		);
		expect(caps).toEqual(expected);
		expect(peak).toBe(expected.length);
		expect(rows.map((r) => r.id).sort()).toEqual(jobs.map((j) => j.id).sort());
	}
});
