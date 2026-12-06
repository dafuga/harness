import { afterEach, describe, expect, test, vi } from 'vitest';
import { handoffLimitMs } from '../../../src/commands/development-tooling/build-command/buildFailureHandoff';
import { registryBuild, registryRow } from './componentRegistryFixture';

const pin = { branch: 'build/integration-4dec', commit: 'c0de10' };
const existing = () => [
	registryRow('PageHeader', 'bgpgkd', pin),
	registryRow('StatusChip', 'xy6k6y', pin)
];
const differs = {
	passed: false,
	detail: 'e77 [example] expected: text "Needs you"; seen: not in the page'
};

afterEach(() => void vi.useRealTimers());

describe('a failure hand-off that never returns', () => {
	test('is given up at its bound: the build ends blocked, the receipt says why, the list state is differs', async () => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
		let ended = false;
		const running = registryBuild({
			rows: existing(),
			judged: (part) => (part.component === 'StatusChip' ? differs : { passed: true, detail: '' }),
			outcome: (module) =>
				module === 'hub.StatusChip' ? { status: 'failed', checkPassed: false, turns: 1 } : {},
			change: async () => ({ cause: 'compat', detail: 'new prop required', ran: [] }),
			handoff: () => new Promise(() => undefined)
		}).finally(() => (ended = true));
		for (let turn = 0; turn < 50 && !ended; turn++)
			await vi.advanceTimersByTimeAsync(handoffLimitMs);
		expect(ended).toBe(true);
		const built = await running;
		expect(built.result.status).toBe('build-blocked');
		expect(built.part('StatusChip').stages.at(-1)).toMatchObject({
			result: 'fail',
			cause: 'compat'
		});
		expect(built.part('StatusChip').handoff?.reason).toMatch(/did not return within/);
		expect(built.part('StatusChip').registry).toMatchObject({ state: 'differs' });
	});
});
