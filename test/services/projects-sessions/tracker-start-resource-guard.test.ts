import { expect, test, vi } from 'vitest';
import { retryRung } from '../../../src/services/agents-providers/tracker-dispatcher-service/runGiveUp';
import { guardStartResources } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerStartResourceGuard';
import { trackerResourceHoldPrefix } from '../../../src/utils/projects-sessions/trackerHostResourceHold';
import { withTempDir } from '../../support/temporary';
import { healthyHost, trackerResourceHost } from '../../support/trackerHostResourceFixture';
import type { TrackerHostLaunchConfig } from '../../../src/services/projects-sessions/tracker-native-runtime-service/nativeTrackerHostEffects.types';
import type { TrackerResourceScenario } from '../../support/trackerHostResourceFixture.types';

const signal = new AbortController().signal;

function resources(host: TrackerResourceScenario) {
	return {
		cores: () => host.cores,
		load: () => host.load,
		memory: () => ({ availableMB: host.availableMB, freePercent: host.freePercent }),
		volume: () => ({ freeGB: host.freeGB, freeInodes: host.freeInodes })
	};
}

test('a disk hold that appears after admission is reported as the hold, not as a host refusal', () =>
	withTempDir('hnt-guard-', async (root) => {
		const fixture = trackerResourceHost(root, 'fixture-linux');
		try {
			fixture.queue('grd0000001', 'Harbor');
			const host = { ...healthyHost };
			const start = vi.fn(async () => undefined);
			const guarded = guardStartResources(start, {
				store: fixture.runtime.store,
				config: {} as TrackerHostLaunchConfig,
				routeFor: () => ({ repo: root, platform: 'linux' }) as never,
				hostResources: resources(host)
			});
			const reservation = { run: { item_id: 'grd0000001' } };
			await guarded(reservation, signal, '');
			expect(start).toHaveBeenCalledTimes(1);
			host.freeGB = 1;
			const event = await guarded(reservation, signal, '');
			expect(start).toHaveBeenCalledTimes(1);
			expect(event).toEqual({
				type: 'startup-failed',
				reason: expect.stringMatching(`^${trackerResourceHoldPrefix}only 1\\.0 GB disk free`)
			});
			expect(event?.type === 'startup-failed' && event.reason).not.toMatch(/declined|Antigravity/);
		} finally {
			fixture.database.close();
		}
	}));

test('a startup refused by a resource hold is retried on the same model without using the budget', () => {
	const pick = vi.fn(() => ({ rung: 'sonnet-high' }));
	const policy = { pickModel: pick, maxRetries: 1 } as never;
	const run = {
		attempt: 9,
		cli: 'claude',
		model: 'claude-sonnet-5-5',
		failure_reason: `${trackerResourceHoldPrefix}only 1.0 GB disk free on /tmp (need at least 5 GB)`
	} as never;
	expect(retryRung({} as never, run, policy, true)).toBe('sonnet-high');
	const refused = { ...(run as object), failure_reason: 'Sign in to Claude Code' } as never;
	expect(retryRung({} as never, refused, policy, true)).toBeNull();
});
