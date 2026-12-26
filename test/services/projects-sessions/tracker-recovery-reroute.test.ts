import { expect, test } from 'vitest';
import { TrackerItemReadRepository } from '../../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { TrackerRunReadRepository } from '../../../src/repositories/projects-sessions/TrackerRunReadRepository';
import { recoveryRung } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerRecoveryHistory';
import { quotaNode } from '../../support/trackerQuotaPauseFixture';
import { create, latestRun, launch, prefer, withHost } from '../../support/trackerTaskTypeHost';

test.each(['failed', 'timed_out', 'abandoned'] as const)(
	'a watchdog retry of a %s run takes the current routing, not that model',
	(outcome) =>
		withHost(async (host) => {
			await host.api('POST', '/autolaunch/prefer', prefer);
			const id = await create(host, 'Add the synthetic export view');
			await launch(host, id);
			const runs = new TrackerRunReadRepository(host.database, quotaNode);
			const items = new TrackerItemReadRepository(host.database, () => host.clock.now);
			const old = {
				...runs.list({ itemId: id })[0],
				state: 'finished' as const,
				outcome,
				failure_reason: 'synthetic failure',
				model: 'claude-fable-5-2',
				rung: 'fable'
			};
			const rung = recoveryRung(old, items.getStored(id), quotaNode)!;
			host.database.prepare("UPDATE runs SET state = 'finished', outcome = ?").run(outcome);
			host.endSessions();
			const fields = { status: 'in_progress', auto: null };
			host.runtime.store.appendLocal({ itemId: id, fields });
			const result = await host.runtime.dispatch!.request(id, {
				source: 'recovery',
				token: 'relaunch-token',
				expectedAuto: null,
				rung
			});
			expect(result).toMatchObject({ status: 'requested' });
			expect(latestRun(host, id).id).toBeGreaterThan(old.id);
			expect(latestRun(host, id).model).toBe('claude-sonnet-5-5');
		})
);

test('a watchdog retry of a clean Ember exit takes the current routing, not that model', () =>
	withHost(async (host) => {
		await host.api('POST', '/autolaunch/prefer', prefer);
		const id = await create(host, 'Add the synthetic export view');
		await launch(host, id);
		const runs = new TrackerRunReadRepository(host.database, quotaNode);
		const items = new TrackerItemReadRepository(host.database, () => host.clock.now);
		const old = {
			...runs.list({ itemId: id })[0],
			state: 'finished' as const,
			outcome: 'failed' as const,
			failure_reason: 'session exited without tracker done (exit 0)',
			cli: 'muse',
			rung: 'ember',
			model: 'muse-ember-1.1',
			effort: 'max'
		};
		const rung = recoveryRung(old, items.getStored(id), quotaNode, true)!;
		expect(rung).toMatchObject({
			cli: 'muse',
			model: 'muse-ember-1.1',
			effort: 'max',
			reroute: true
		});
		expect(rung).not.toHaveProperty('climbFrom');
		host.database.prepare("UPDATE runs SET state = 'finished', outcome = 'failed'").run();
		host.endSessions();
		host.runtime.store.appendLocal({
			itemId: id,
			fields: { status: 'in_progress', auto: null }
		});
		const result = await host.runtime.dispatch!.request(id, {
			source: 'recovery',
			token: 'relaunch-token',
			expectedAuto: null,
			rung
		});
		expect(result).toMatchObject({ status: 'requested' });
		expect(latestRun(host, id).id).toBeGreaterThan(old.id);
		expect(latestRun(host, id)).toMatchObject({ cli: 'claude', model: 'claude-sonnet-5-5' });
	}));

test('a watchdog retry of a clean Ember exit preserves an explicit model pin', () =>
	withHost(async (host) => {
		const id = await create(host, 'Add the synthetic export view');
		await launch(host, id);
		const runs = new TrackerRunReadRepository(host.database, quotaNode);
		const items = new TrackerItemReadRepository(host.database, () => host.clock.now);
		host.runtime.store.appendLocal({
			itemId: id,
			fields: { status: 'in_progress', auto: null, model: 'gpt-6.2-sol:high' }
		});
		const old = {
			...runs.list({ itemId: id })[0],
			state: 'finished' as const,
			outcome: 'failed' as const,
			failure_reason: 'session exited without tracker done (exit 0)',
			cli: 'muse',
			rung: 'ember',
			model: 'muse-ember-1.1',
			effort: 'max'
		};
		const rung = recoveryRung(old, items.getStored(id), quotaNode, true)!;
		expect(rung).toMatchObject({ cli: 'muse', model: 'muse-ember-1.1', reroute: true });
		host.database.prepare("UPDATE runs SET state = 'finished', outcome = 'failed'").run();
		host.endSessions();
		const result = await host.runtime.dispatch!.request(id, {
			source: 'recovery',
			token: 'relaunch-token',
			expectedAuto: null,
			rung
		});
		expect(result).toMatchObject({ status: 'requested' });
		expect(latestRun(host, id).id).toBeGreaterThan(old.id);
		expect(latestRun(host, id)).toMatchObject({
			cli: 'codex',
			model: 'gpt-6.2-sol',
			effort: 'high'
		});
	}));
