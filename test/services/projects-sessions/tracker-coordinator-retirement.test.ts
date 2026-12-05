import { expect, test } from 'vitest';
import { TrackerItemReadRepository } from '../../../src/repositories/projects-sessions/TrackerItemReadRepository';
import {
	coordinatorRetiredReason,
	isCoordinatorTask
} from '../../../src/utils/agents-providers/trackerTaskType';
import {
	configuredTaskRoute,
	fixedTaskRoute
} from '../../../src/utils/agents-providers/fixedTaskRoute';
import { ladderFrom } from '../../../src/utils/agents-providers/parseTrackerModelSpec';
import {
	schedulingHold,
	startable
} from '../../../src/services/agents-providers/tracker-dispatcher-service/launchEligibility';
import {
	formatTrackerHostBrief,
	trackerLaunchContext
} from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostBrief';
import { listHomeSchedule } from '../../../packages/reports/src/lib/projects-sessions/hub-home/homeSchedule';
import { quotaNode } from '../../support/trackerQuotaPauseFixture';
import { create, latestRun, withHost } from '../../support/trackerTaskTypeHost';

const now = Date.parse('2026-12-01T15:00:00Z');

test('refuses manual launch, auto create, due launch and queued claim for coordinator items', () =>
	withHost(async (host) => {
		const explicitId = await create(host, 'Regular title', { kind: 'coordinator' });
		const inferredId = await create(host, 'Coordinate the release push');
		for (const id of [explicitId, inferredId]) {
			const launched = await host.api('POST', `/items/${id}/launch`, { computer: quotaNode });
			expect(launched.status).toBe(409);
			expect(launched.body.error).toBe(coordinatorRetiredReason);
		}
		const autoAdd = await host.api('POST', '/items', {
			title: 'Orchestrator: run the pipeline',
			auto: true
		});
		expect(autoAdd.status).toBe(409);
		expect(autoAdd.body.error).toBe(coordinatorRetiredReason);
		// Daniel/CoS creating a coordinator item never auto-requests a launch.
		const cosAdd = await host.api(
			'POST',
			'/items',
			{ title: 'Coordinate the rollout', agent: 'harness' },
			'Chief of Staff'
		);
		expect(cosAdd.status).toBe(201);
		expect(cosAdd.body.auto).toBeNull();
		// Even a pre-existing queued launch token on a coordinator item is never claimed or started.
		host.runtime.store.appendLocal({
			itemId: inferredId,
			fields: { auto: 'stale-token', launch_target: quotaNode, launch_source: 'manual' }
		});
		await host.tick();
		expect(latestRun(host, inferredId)).toBeUndefined();
	}));

test('dispatcher eligibility, routes and Hub Home schedule reject coordinator sessions with exact reason', () => {
	const item = {
		id: 'coord12345',
		title: 'Coordinate module wave',
		status: 'open' as const,
		kind: 'task',
		agent: 'harness',
		owner: 'Chief of Staff',
		deleted: false,
		awaitingAnswer: false,
		scheduleOff: false,
		recurring: false,
		parkedUntil: Number.NaN,
		task_type: 'coordinator'
	};
	expect(isCoordinatorTask(item)).toBe(true);
	expect(startable(item)).toBe(false);
	expect(schedulingHold(item, now)).toBe(coordinatorRetiredReason);
	const ladder = ladderFrom();
	expect(fixedTaskRoute(item, ladder, 'coordinator')).toBeUndefined();
	expect(
		configuredTaskRoute(ladder, 'coordinator', {
			cfg: { autolaunch: { taskRoutes: { coordinator: ['opus:high'] } } }
		})
	).toBeUndefined();
	const schedule = listHomeSchedule(
		{
			items: [
				{
					id: item.id,
					title: item.title,
					status: 'open',
					updated_at: '2026-12-01T14:00:00.000Z',
					due: '2026-12-01T14:30:00.000Z',
					kind: 'task',
					agent: 'harness',
					taskType: 'coordinator'
				}
			],
			runs: []
		},
		[],
		now
	);
	expect(schedule.overdue[0]?.whenDue).toMatchObject({
		state: 'blocked',
		reason: coordinatorRetiredReason
	});
});

test('host briefs drop coordinator instructions and re-point module-job parents away from coordinators', () =>
	withHost(async (host) => {
		const parentId = await create(host, 'Coordinate module wave');
		const childId = await create(host, 'Harness module job: build parser', {
			parent: parentId,
			owner: `${parentId.slice(0, 6)} coordinator`
		});
		const child = new TrackerItemReadRepository(host.database, () => host.clock.now).getStored(
			childId
		);
		const brief = formatTrackerHostBrief(child, 'Run tracker done.');
		expect(brief).not.toContain('harness-coordinator/SKILL.md');
		expect(brief).not.toContain('Coordinators:');
		const context = trackerLaunchContext(
			host.runtime.store,
			child,
			{
				id: 1,
				item_id: childId,
				node: quotaNode,
				attempt: 1,
				state: 'running',
				rung: 'haiku',
				model: 'claude-haiku-5-5',
				effort: 'medium',
				cli: 'claude',
				auto_token: 'tok-1',
				launch_source: 'manual',
				escalated_from: null,
				pinned: false,
				kind: 'module-job',
				project: 'harness',
				reason: 'module job',
				eta_at: null,
				outcome: null,
				failure_reason: null,
				queued_at: now,
				started_at: now,
				ended_at: null,
				revision: 1
			},
			{ repo: '/tmp/harness', platform: 'macos' }
		);
		expect(context).toContain(`Owner item: ${parentId}`);
		expect(context).toContain(coordinatorRetiredReason);
	}));

test('blocking a child with waiting on coordinator re-points to its owner item', () =>
	withHost(async (host) => {
		const ownerId = await create(host, 'Coordinate module wave');
		const childId = await create(host, 'Harness module job: build parser', {
			parent: ownerId,
			owner: `${ownerId.slice(0, 6)} coordinator`
		});
		const blocked = await host.api('POST', `/items/${childId}/block`, {
			reason: `contract mismatch; waiting on coordinator ${ownerId.slice(0, 6)} to fix contract`
		});
		expect(blocked.status).toBe(200);
		expect(blocked.body.blocked_reason).toContain(`waiting on owner ${ownerId.slice(0, 6)}`);
		expect(blocked.body.blocked_reason).not.toMatch(/waiting on coordinator/i);

		const parentOnlyId = await create(host, 'Harness module job: build lexer', {
			parent: ownerId,
			owner: 'Chief of Staff'
		});
		const blockedParent = await host.api('POST', `/items/${parentOnlyId}/block`, {
			reason: 'waiting on the coordinator'
		});
		expect(blockedParent.status).toBe(200);
		expect(blockedParent.body.blocked_reason).toContain(`waiting on owner ${ownerId.slice(0, 6)}`);
	}));
