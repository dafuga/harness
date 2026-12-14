import { expect, test } from 'vitest';
import type { TrackerRunReceipt } from '../../../src/services/agents-providers/TrackerDispatcherService.types';
import { TrackerItemReadRepository } from '../../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { automaticHostHold } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerQueueAdmission';
import { quotaClock, quotaHost, quotaNode } from '../../support/trackerQuotaPauseFixture';
import { withTempDir } from '../../support/temporary';

const hour = 60 * 60_000;

test('autolaunch pause stops GitHub-adapter due items and idle-work watchdog launches', () =>
	withTempDir('hnt-pause-all-', async (root) => {
		const host = quotaHost(root);
		try {
			expect((await host.api('POST', '/autolaunch/pause')).body).toEqual({ paused: true });
			host.runtime.store.appendLocal({
				itemId: 'ghadap0001',
				fields: {
					title: 'BuildFlexity #2652: Account detail permissions',
					kind: 'task',
					status: 'open',
					project: 'Harness',
					computer: quotaNode,
					due: new Date(quotaClock - hour).toISOString(),
					adapter_due_owner: quotaNode
				}
			});
			// Advance past the 120-minute idle-work threshold so watchdog idle-work would fire.
			host.clock.now = quotaClock + 3 * hour;
			await host.runtime.watchdog!.tick(new AbortController().signal);
			await host.tick();
			expect(host.runs()).toEqual([]);

			const autoRequest = await host.runtime.dispatch!.request('ghadap0001', {
				source: 'automatic',
				token: 'auto-while-paused',
				unchangedSince: host.clock.now
			});
			expect(autoRequest).toEqual({ status: 'held', reason: 'automatic launch is paused' });
		} finally {
			host.database.close();
		}
	}));

test('autolaunch pause stops recovery, queued automatic claims, and host start while allowing manual launches', () =>
	withTempDir('hnt-pause-paths-', async (root) => {
		const host = quotaHost(root);
		try {
			expect((await host.api('POST', '/autolaunch/pause')).body).toEqual({ paused: true });
			host.queue('autoque001', { launch_source: 'automatic' });
			host.queue('dueque0002', { launch_source: 'due', due: '2026-11-25T11:00:00Z' });
			host.queue('recque0003', { launch_source: 'recovery', status: 'in_progress' });
			host.queue('manual0004', { launch_source: 'manual' });
			await host.tick();
			await host.tick();
			expect(host.runs()).toEqual([{ item_id: 'manual0004', cli: 'claude', state: 'running' }]);

			const recoveryRequest = await host.runtime.dispatch!.request('recque0003', {
				source: 'recovery',
				token: 'recover-while-paused',
				expectedAuto: 'recque0003',
				rung: { id: 'sonnet', cli: 'claude', model: 'claude-sonnet-5-5', effort: 'medium' }
			});
			expect(recoveryRequest).toEqual({ status: 'held', reason: 'automatic launch is paused' });

			const item = new TrackerItemReadRepository(host.database).getStored('autoque001');
			const automaticRun = {
				id: 99,
				item_id: 'autoque001',
				node: quotaNode,
				auto_token: 'autoque001',
				attempt: 1,
				cli: 'claude',
				model: 'sonnet',
				state: 'queued',
				queued_at: quotaClock,
				started_at: null,
				ended_at: null,
				revision: 0,
				launch_source: 'automatic'
			} as unknown as TrackerRunReceipt;
			expect(
				automaticHostHold(host.runtime.store, item, automaticRun, {
					now: () => quotaClock,
					paused: () => true
				})
			).toBe(true);
		} finally {
			host.database.close();
		}
	}));
