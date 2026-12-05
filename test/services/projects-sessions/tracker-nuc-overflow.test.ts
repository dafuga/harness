import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { TrackerSyncAuthService } from '../../../src/services/networking-security/TrackerSyncAuthService';
import { trackerFleetMachineStore } from '../../../src/services/projects-sessions/tracker-native-runtime-service/nativeTrackerLinks';
import { TrackerPersistenceService } from '../../../src/services/projects-sessions/TrackerPersistenceService';
import { TrackerSpokeSyncService } from '../../../src/services/projects-sessions/TrackerSpokeSyncService';
import type { TrackerWireValue } from '../../../src/services/projects-sessions/TrackerHubSyncService.types';
import { chooseTrackerFleetHost } from '../../../src/services/projects-sessions/tracker-native-runtime-service/composeTrackerFleet';
import { trackerHostCapacityHold } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostAdmission';
import { assignTrackerLaunches } from '../../../src/services/projects-sessions/tracker-machine-service/assignTrackerLaunches';
import { fixtureSecret, wire } from '../../support/trackerDispatchQueueFixture';
import { fixturePolicy } from '../../support/trackerDispatcherFixture';
import {
	call,
	exchangeFleetReport,
	fleet,
	fleetReport,
	hubNode,
	peerNode
} from '../../support/trackerFleetFixture';

const nov30 = Date.parse('2026-11-30T12:00:00Z');

beforeEach(() => vi.stubEnv('TRACKER_NUC_EXCLUDED_TERMS', 'Restricted Project,Restricted Contact'));
afterEach(() => vi.unstubAllEnvs());

function nucReport(nodes: ReturnType<typeof fleet>, freeSlots = 6) {
	const base = fleetReport(nodes, 'dcnuc3', ['harness', 'another-project'], freeSlots);
	return {
		...base,
		runner: { ...base.runner, automatic_enabled: true },
		resources: {
			...base.resources,
			cores: 8,
			load: [0.2, 0.2, 0.4],
			ram: {
				total_mb: 64_168,
				used_mb: 6_882,
				available_mb: 57_286,
				available_pct: 89.3
			}
		}
	};
}

function nucFleet(extra?: Parameters<typeof fleet>[0]) {
	const secret = 'synthetic dedicated overflow fixture key';
	const nodes = fleet({
		...extra,
		syncResponder: {
			auth: new TrackerSyncAuthService(fixtureSecret),
			nodeAuth: new Map([['dcnuc3', new TrackerSyncAuthService(secret)]]),
			now: Date.now,
			machines: trackerFleetMachineStore()
		}
	});
	const nucDb = new DatabaseSync(':memory:');
	const nucClient = new TrackerSpokeSyncService({
		store: new TrackerPersistenceService(nucDb, 'dcnuc3', { now: () => nodes.clock.at }),
		secret,
		nodeScoped: true,
		transport: wire(nodes.hub.sync!)
	});
	const add = async (title: string, ...args: string[]) =>
		(await call(nodes.hub, ['add', title, '--auto', '--force', ...args])).data;
	return {
		nodes,
		add,
		sendNuc: (freeSlots = 6) => {
			const report = nucReport(nodes, freeSlots);
			return nucClient
				.exchangeMachine(report as unknown as TrackerWireValue, [])
				.then(() => report);
		},
		close: () => {
			nucDb.close();
			nodes.close();
		}
	};
}

test('overflows eligible Gemini and Codex work to dcnuc3 when Macs are full or MB2 is over load', async () => {
	const env = nucFleet({
		validateModel: () => undefined,
		planLaunch: (fields) => ({
			...fields,
			computer: fields.computer ?? hubNode,
			launch_target: fields.computer ?? hubNode
		})
	});
	try {
		env.nodes.clock.at = nov30;
		await env.nodes.tick();
		await env.sendNuc(6);
		const calmMb2 = fleetReport(env.nodes, peerNode, ['harness'], 10);
		calmMb2.resources.load = [2, 2, 2];
		await exchangeFleetReport(env.nodes, calmMb2);
		const addAuto = (title: string, ...extra: string[]) =>
			env.add(title, '--agent', 'harness', ...extra, '--computer', 'auto');
		expect(await addAuto('Fix parser test')).toMatchObject({ computer: peerNode });
		env.nodes.clock.at += 1000;
		const busyMb2 = fleetReport(env.nodes, peerNode, ['harness'], 10);
		busyMb2.resources.load = [14, 12.1, 13];
		await exchangeFleetReport(env.nodes, busyMb2);
		expect(await addAuto('Fix unit test flake')).toMatchObject({ computer: 'dcnuc3' });
		expect(await addAuto('Refactor parser', '--model', 'gemini-4-neon')).toMatchObject({
			computer: 'dcnuc3'
		});
		await assertNucExclusions(env);
		env.nodes.clock.at += 1000;
		await exchangeFleetReport(env.nodes, fleetReport(env.nodes, peerNode, ['harness'], 0));
		expect(await addAuto('Run queued overflow task')).toMatchObject({ computer: 'dcnuc3' });
		expect(await addAuto('Claude queued task', '--model', 'sonnet')).toMatchObject({
			computer: 'dcnuc3'
		});
	} finally {
		env.close();
	}
});

async function assertNucExclusions(env: ReturnType<typeof nucFleet>) {
	const keptOffNuc = [
		['Fix iOS simulator capture'],
		['Prune primary Mac worktrees'],
		['Verify signed-in browser OAuth'],
		['Sync Restricted Project billing'],
		['Follow up with client', '--notes', 'Check timeline with Restricted Contact']
	];
	for (const [title, ...extra] of keptOffNuc) {
		expect(
			await env.add(title, '--agent', 'harness', ...extra, '--computer', 'auto')
		).toMatchObject({ computer: peerNode });
	}
	expect(
		await env.add('Fix invoice export', '--agent', 'another-project', '--computer', 'auto')
	).toMatchObject({ computer: 'auto' });
}

test('assignTrackerLaunches and chooseTrackerFleetHost overflow queued items to dcnuc3', async () => {
	const env = nucFleet();
	try {
		env.nodes.clock.at = nov30;
		await env.nodes.tick();
		const nuc = await env.sendNuc(1);
		const fullMb2 = fleetReport(env.nodes, peerNode, ['harness'], 0);
		await exchangeFleetReport(env.nodes, fullMb2);
		seedOverflowQueue(env.nodes.hub.store);
		const view = {
			machines: env.nodes.hub.machines,
			now: () => env.nodes.clock.at,
			samples: () => [nuc, fullMb2]
		};
		assignTrackerLaunches(view);
		expect((await call(env.nodes.hub, ['show', 'queued0000'])).data).toMatchObject({
			computer: null,
			launch_target: null
		});
		expect((await call(env.nodes.hub, ['show', 'queued0001'])).data).toMatchObject({
			computer: 'dcnuc3',
			launch_target: 'dcnuc3'
		});
		expect((await call(env.nodes.hub, ['show', 'queued0002'])).data).toMatchObject({
			computer: null,
			launch_target: null
		});
		const choose = chooseTrackerFleetHost(
			fixturePolicy(() => env.nodes.clock.at, { admit: () => trackerHostCapacityHold }),
			view
		);
		const dueItem = {
			id: 'overflow01',
			title: 'Fix parser edge case',
			kind: 'task' as const,
			status: 'open' as const,
			project: 'harness'
		};
		expect(choose(dueItem, { source: 'due', requestedNode: hubNode })).toMatchObject({
			node: 'dcnuc3'
		});
		expect(
			choose({ ...dueItem, model: 'sonnet' }, { source: 'due', requestedNode: hubNode })
		).toMatchObject({ node: 'dcnuc3' });
	} finally {
		env.close();
	}
});

function seedOverflowQueue(store: TrackerPersistenceService) {
	for (const id of ['queued0000', 'queued0001', 'queued0002']) {
		store.appendLocal({
			itemId: id,
			fields: {
				title: `Overflow ${id}`,
				kind: 'task',
				status: 'open',
				project: 'harness',
				...(id === 'queued0000' && { adapter_instructions: 'Follow up with Restricted Contact' }),
				auto: id
			}
		});
	}
}
