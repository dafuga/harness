import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { assignTrackerLaunches } from '../../../src/services/projects-sessions/tracker-machine-service/assignTrackerLaunches';
import {
	hasLocalMuseKey,
	localTrackerCapabilities,
	trackerMuseKeyCapability,
	trackerRequiredCapabilities,
	trackerRequiresMuseKey
} from '../../../src/services/projects-sessions/tracker-machine-service/trackerLaunchCapabilities';
import { trackerLaunchPlacement } from '../../../src/services/projects-sessions/tracker-machine-service/trackerLaunchPlacement';
import { chooseTrackerFleetHost } from '../../../src/services/projects-sessions/tracker-native-runtime-service/composeTrackerFleet';
import { trackerHostLaunch } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostLaunch';
import { trackerFleetMachineStore } from '../../../src/services/projects-sessions/tracker-native-runtime-service/nativeTrackerLinks';
import { TrackerSyncAuthService } from '../../../src/services/networking-security/TrackerSyncAuthService';
import { fixtureSecret } from '../../support/trackerDispatchQueueFixture';
import { call, fleet, fleetReport, hubNode, peerNode } from '../../support/trackerFleetFixture';

function capabilityReport(
	nodes: ReturnType<typeof fleet>,
	node: string,
	freeSlots: number,
	capabilities?: string[]
) {
	const base = fleetReport(nodes, node, ['harness'], freeSlots);
	return {
		...base,
		runner: {
			...base.runner,
			automatic_enabled: true,
			capacity: { ...base.runner.capacity, ...(capabilities ? { capabilities } : {}) }
		}
	};
}

function createFleetWithMachines() {
	const machines = trackerFleetMachineStore();
	const nodes = fleet({
		manualLaunch: true,
		syncResponder: { auth: new TrackerSyncAuthService(fixtureSecret), now: Date.now, machines },
		planLaunch: (fields) => ({
			...fields,
			computer: fields.computer ?? hubNode,
			launch_target: fields.computer ?? hubNode
		})
	});
	return { nodes, machines };
}

test('detects non-empty ~/.config/muse/meta-api-key without reading or copying secrets', () => {
	const home = mkdtempSync(join(tmpdir(), 'harness-muse-cap-'));
	try {
		expect(hasLocalMuseKey(home)).toBe(false);
		expect(localTrackerCapabilities(home)).toEqual([]);
		const keyDir = join(home, '.config', 'muse');
		mkdirSync(keyDir, { recursive: true });
		const keyFile = join(keyDir, 'meta-api-key');
		writeFileSync(keyFile, '', { mode: 0o600 });
		expect(hasLocalMuseKey(home)).toBe(false);
		writeFileSync(keyFile, 'placeholder-not-a-secret', { mode: 0o600 });
		expect(hasLocalMuseKey(home)).toBe(true);
		expect(localTrackerCapabilities(home)).toEqual([trackerMuseKeyCapability]);
	} finally {
		rmSync(home, { recursive: true, force: true });
	}
});

test('identifies Ember and muse-* tasks without false positives on substrings', () => {
	expect(trackerRequiresMuseKey({ title: 'Design one Harness page (Ember)' })).toBe(true);
	expect(trackerRequiresMuseKey({ title: 'Run UI design', model: 'muse-ember-1.1' })).toBe(true);
	expect(trackerRequiresMuseKey({ title: 'Run UI design', brief: 'Use muse-ember-1.1' })).toBe(
		true
	);
	expect(
		trackerRequiresMuseKey({
			title: 'Run UI design',
			notes_log: [{ text: 'Create designs using UIDesignFactory on Ember only.' }]
		})
	).toBe(true);
	expect(trackerRequiredCapabilities({ title: 'Remember to update December docs' })).toEqual([]);
	expect(trackerRequiredCapabilities({ title: 'Fix auto launch', notes: 'Member list' })).toEqual(
		[]
	);
});

test('routes Ember auto-launches only to Macs advertising muse-key and fails early otherwise', async () => {
	const { nodes, machines } = createFleetWithMachines();
	const addEmber = (title: string, computer: string) =>
		call(nodes.hub, [
			'add',
			title,
			'--agent',
			'harness',
			'--auto',
			'--force',
			'--computer',
			computer
		]);
	try {
		await nodes.tick();
		machines.record(capabilityReport(nodes, peerNode, 10, []));
		machines.record(capabilityReport(nodes, hubNode, 2, [trackerMuseKeyCapability]));
		expect(await addEmber('Design Harness page (Ember)', 'auto')).toMatchObject({
			status: 201,
			data: { computer: hubNode }
		});
		expect((await addEmber('Run UIDesignFactory with muse-ember-1.1', peerNode)).status).toBe(409);
		machines.record(capabilityReport(nodes, hubNode, 0, [trackerMuseKeyCapability]));
		expect(await addEmber('Draw design sheet on Ember only', 'auto')).toMatchObject({
			status: 201,
			data: { computer: hubNode }
		});
		machines.record(capabilityReport(nodes, hubNode, 2, []));
		expect((await addEmber('Another Ember-only design task', 'auto')).status).toBe(409);
	} finally {
		nodes.close();
	}
});

test('reads Ember requirements from item_notes on existing items during tracker launch', async () => {
	const { nodes, machines } = createFleetWithMachines();
	try {
		await nodes.tick();
		machines.record(capabilityReport(nodes, peerNode, 10, []));
		machines.record(capabilityReport(nodes, hubNode, 2, [trackerMuseKeyCapability]));
		const created = await call(nodes.hub, ['add', 'Design Hub inbox page', '--agent', 'harness']);
		const id = created.data.id as string;
		await call(nodes.hub, ['note', id, 'Run UIDesignFactory with muse-ember-1.1 only.']);
		expect((await call(nodes.hub, ['launch', id, '--computer', peerNode])).status).toBe(409);
		expect(await call(nodes.hub, ['launch', id, '--computer', 'auto'])).toMatchObject({
			status: 200,
			data: { computer: hubNode }
		});
	} finally {
		nodes.close();
	}
});

test('hub assignment and fleet failover never route Ember tasks to a Mac without muse-key', async () => {
	const nodes = fleet();
	try {
		await nodes.tick();
		const { id } = (await call(nodes.hub, ['add', 'Design page (Ember)', '--agent', 'harness']))
			.data;
		nodes.hub.store.appendLocal({ itemId: id, fields: { auto: 'ember-token' } });
		const view = {
			machines: nodes.hub.machines,
			now: () => nodes.clock.at,
			samples: () => [
				capabilityReport(nodes, hubNode, 0, [trackerMuseKeyCapability]),
				capabilityReport(nodes, peerNode, 10, [])
			]
		};
		expect(
			trackerLaunchPlacement({ title: 'Design page (Ember)', project: 'harness' }, view)
		).toBeUndefined();
		assignTrackerLaunches(view);
		expect((await call(nodes.hub, ['show', id])).data).toMatchObject({
			computer: null,
			launch_target: null
		});
		const choose = chooseTrackerFleetHost(
			{
				node: hubNode,
				chooseHost: () => ({ node: hubNode, why: 'local' }),
				pickModel: () => ({
					rung: { id: 'gemini-4-neon', cli: 'gemini', model: 'gemini-4-neon' },
					kind: 'feature',
					reason: 'default'
				}),
				admit: () => 'Tracker host is at session capacity'
			} as never,
			view
		);
		expect(
			choose(
				{ id, title: 'Design page (Ember)', kind: 'task', status: 'open', project: 'harness' },
				{ source: 'automatic', requestedNode: hubNode }
			).node
		).toBeNull();
	} finally {
		nodes.close();
	}
});

test('host reports local capabilities and holds Ember tasks when muse-key is missing', () => {
	const nodes = fleet();
	const item = {
		id: 'ember01',
		title: 'Design one page (Ember)',
		kind: 'task',
		status: 'open' as const,
		project: 'harness'
	};
	const intent = { source: 'automatic' as const, target: peerNode, token: 'tok' };
	const rung = { id: 'claude', cli: 'claude' as const, model: 'claude-sonnet-5-5' };
	try {
		const makeHost = (caps: readonly string[]) =>
			trackerHostLaunch(
				nodes.peer.store,
				{
					repositories: { harness: { repo: '/tmp/harness', platform: 'macos' } },
					driver: '/bin/sh'
				},
				{ capabilities: () => caps, now: () => nodes.clock.at }
			);
		const withoutKey = makeHost([]);
		expect(withoutKey.runner.capacity?.().capabilities).toEqual([]);
		expect(withoutKey.policy.admit(item, intent, rung)).toContain('Muse key capability');
		const withKey = makeHost([trackerMuseKeyCapability]);
		expect(withKey.runner.capacity?.().capabilities).toEqual([trackerMuseKeyCapability]);
		expect(withKey.policy.admit(item, intent, rung)).toBeNull();
	} finally {
		nodes.close();
	}
});
