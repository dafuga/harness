// @harness-uid u_trackerparitywait
import { rm, writeFile } from 'node:fs/promises';
import { createTempDirectory } from '../../support/temporary';
import { join } from 'node:path';
import { afterEach, expect, test, vi } from 'vitest';
import { parityGateWait } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerLaunchWait';

const now = Date.parse('2026-12-20T04:00:00.000Z');
let dir: string | undefined;

afterEach(async () => {
	vi.unstubAllEnvs();
	if (dir) await rm(dir, { recursive: true, force: true });
	dir = undefined;
});

async function verdictFile(body: unknown): Promise<string> {
	dir = await createTempDirectory('parity-verdict-');
	const file = join(dir, 'verdict.json');
	await writeFile(file, JSON.stringify(body));
	vi.stubEnv('HUB_PARITY_VERDICT_FILE', file);
	return file;
}

const runtime = { now: () => now };

test('a gated item with a fresh blocked verdict waits on the named prerequisites', async () => {
	await verdictFile({
		checkedAt: new Date(now).toISOString(),
		items: {
			hmwqnqhn0s: {
				mode: 'signed-in-ios',
				ready: false,
				blockers: ['handoffIos: no script-only iOS simulator owner approval adapter']
			}
		}
	});
	expect(parityGateWait(runtime, { id: 'hmwqnqhn0s' })).toBe(
		'waiting on Hub parity gate (signed-in-ios): handoffIos: no script-only iOS simulator owner approval adapter'
	);
	expect(parityGateWait(runtime, { id: 'other-item' })).toBeUndefined();
});

test('a fresh ready verdict and an absent verdict file leave launches untouched', async () => {
	expect(parityGateWait(runtime, { id: 'hmwqnqhn0s' })).toBeUndefined();
	await verdictFile({
		checkedAt: new Date(now).toISOString(),
		items: { hmwqnqhn0s: { mode: 'signed-in-ios', ready: true, blockers: [] } }
	});
	expect(parityGateWait(runtime, { id: 'hmwqnqhn0s' })).toBeUndefined();
});

test('a stale verdict waits for refreshed readiness evidence', async () => {
	await verdictFile({
		checkedAt: new Date(now - 31 * 60_000).toISOString(),
		items: { hmwqnqhn0s: { mode: 'signed-in-ios', ready: false, blockers: ['handoffIos'] } }
	});
	expect(parityGateWait(runtime, { id: 'hmwqnqhn0s' })).toContain('verdict stale');
});
