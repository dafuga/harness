import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, vi } from 'vitest';
import { trackerLaunchPlacement } from '../../../src/services/projects-sessions/tracker-machine-service/trackerLaunchPlacement';
import { trackerMachineSample } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerFleetSampleSchema';
import { trackerHostAdmission } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostAdmission';
import { chooseTrackerFleetHost } from '../../../src/services/projects-sessions/tracker-native-runtime-service/composeTrackerFleet';
import { configuredLaunchRuntime, fixtureNow } from '../../support/trackerLaunchConfigFixture';
import {
	call,
	exchangeFleetReport,
	fleet,
	fleetReport,
	hubNode,
	peerNode
} from '../../support/trackerFleetFixture';
import { resourceSample } from '../../support/trackerMachineFixture';
import { withTempDir } from '../../support/temporary';

function capabilityReport(
	nodes: ReturnType<typeof fleet>,
	node: string,
	{ freeSlots, museKey }: { freeSlots: number; museKey?: boolean }
) {
	const report = fleetReport(nodes, node, ['harness'], freeSlots);
	return {
		...report,
		runner: {
			...report.runner,
			automatic_enabled: true,
			capacity: {
				...report.runner.capacity,
				...(museKey !== undefined ? { capabilities: { museKey } } : {})
			}
		}
	};
}

test('fleet sample schema preserves runner capabilities.museKey', () => {
	const at = new Date(fixtureNow).toISOString();
	const capacity = {
		freeSlots: 4,
		projects: { harness: { freeGB: 100, freePct: 30 } },
		capabilities: { museKey: true }
	};
	const parsed = trackerMachineSample.safeParse({
		node: hubNode,
		at,
		runner: { enabled: true, last_tick_at: at, last_error: null, capacity },
		resources: resourceSample(fixtureNow)
	});
	expect(parsed.success).toBe(true);
	expect(parsed.data?.runner.capacity).toMatchObject({ capabilities: { museKey: true } });
});

test('placement routes Ember/Muse tasks only to computers advertising museKey', async () => {
	const nodes = fleet();
	try {
		await nodes.tick();
		const primary = capabilityReport(nodes, hubNode, { freeSlots: 1, museKey: true });
		const mb2 = capabilityReport(nodes, peerNode, { freeSlots: 19, museKey: false });
		await exchangeFleetReport(nodes, primary);
		await exchangeFleetReport(nodes, mb2);
		const view = {
			machines: nodes.hub.machines,
			now: () => nodes.clock.at,
			samples: () => [primary, mb2]
		};
		expect(trackerLaunchPlacement({ title: 'Update README', agent: 'harness' }, view)?.node).toBe(
			peerNode
		);
		expect(
			trackerLaunchPlacement(
				{
					title: 'Harness: design one Harness page with the new UI factories (Ember)',
					agent: 'harness'
				},
				view
			)?.node
		).toBe(hubNode);
		expect(
			trackerLaunchPlacement(
				{ title: 'Run UI factory', model: 'muse-ember-1.1', agent: 'harness' },
				view
			)?.node
		).toBe(hubNode);
		const busyPrimary = capabilityReport(nodes, hubNode, { freeSlots: 0, museKey: true });
		const noMuseView = { ...view, samples: () => [busyPrimary, mb2] };
		expect(
			trackerLaunchPlacement(
				{ title: 'Design page', notes: 'Run UIDesignFactory on Ember only', agent: 'harness' },
				noMuseView
			)
		).toBeUndefined();
	} finally {
		nodes.close();
	}
});

test('auto-launch placement does not assign Ember tasks to a peer without museKey', async () => {
	const nodes = fleet({
		planLaunch: (fields) => ({
			...fields,
			computer: fields.computer ?? hubNode,
			launch_target: fields.computer ?? hubNode
		})
	});
	try {
		await nodes.tick();
		await exchangeFleetReport(nodes, capabilityReport(nodes, peerNode, { freeSlots: 19 }));
		const unplaced = (
			await call(nodes.hub, [
				'add',
				'Design Hub inbox page',
				'--agent',
				'harness',
				'--auto',
				'--force',
				'--computer',
				'auto',
				'--notes',
				'Run UIDesignFactory on Ember only (muse-ember-1.1)'
			])
		).data;
		expect(unplaced).toMatchObject({ computer: 'auto' });
	} finally {
		nodes.close();
	}
});

test('Mac failover does not move an Ember task to a peer without museKey', async () => {
	const nodes = fleet();
	try {
		await nodes.tick();
		const primary = capabilityReport(nodes, hubNode, { freeSlots: 0, museKey: true });
		const mb2 = capabilityReport(nodes, peerNode, { freeSlots: 19, museKey: false });
		await exchangeFleetReport(nodes, primary);
		await exchangeFleetReport(nodes, mb2);
		const choose = chooseTrackerFleetHost(
			{
				node: hubNode,
				chooseHost: () => ({ node: hubNode, why: 'local' }),
				pickModel: () => ({
					rung: { id: 'gemini-4-neon', cli: 'gemini', model: 'gemini-4-neon', effort: 'medium' },
					why: 'test'
				}),
				admit: () => 'Tracker host is at session capacity'
			} as never,
			{
				machines: nodes.hub.machines,
				now: () => nodes.clock.at,
				samples: () => [primary, mb2]
			}
		);
		const result = choose(
			{
				id: '2ze3ganpx5',
				title: 'Design one Harness page (Ember)',
				agent: 'harness',
				kind: 'task',
				status: 'open'
			},
			{ source: 'automatic', requestedNode: hubNode }
		);
		expect(result.node).toBeNull();
	} finally {
		nodes.close();
	}
});

const admissionRung = {
	id: 'gemini-4-neon',
	model: 'gemini-4-neon',
	cli: 'gemini',
	effort: 'medium'
} as const;
const admissionEmberItem = {
	id: '2ze3ganpx5',
	title: 'Harness: design one Harness page with the new UI factories (Ember)',
	kind: 'task',
	status: 'open'
} as const;
const admissionNormalItem = {
	id: 'norm000001',
	title: 'Update README',
	kind: 'task',
	status: 'open'
} as const;

test('host admission refuses Ember/Muse tasks when local Muse API key is missing', () =>
	withTempDir('hnt-muse-key-', (root) => {
		const { database, runtime } = configuredLaunchRuntime(root);
		const config = {
			managed: {
				tmux: `${root}/tmux`,
				stateDirectory: root,
				trackerBinDirectory: root,
				native: {
					agy: `${root}/agy`,
					codex: `${root}/codex`,
					claude: `${root}/claude`,
					profile: root
				}
			},
			repositories: {}
		};
		const route = { repo: `${root}/harness`, platform: 'macos' } as const;
		const intent = { token: 'mock', target: peerNode, source: 'automatic' } as const;
		vi.stubEnv('HOME', root);
		try {
			const admit = trackerHostAdmission(runtime.store, {
				config,
				routeFor: () => route,
				now: () => fixtureNow
			});
			expect(admit(admissionNormalItem, intent, admissionRung)).toBeNull();
			expect(admit(admissionEmberItem, intent, admissionRung)).toContain('Muse API key');
			mkdirSync(join(root, '.config', 'muse'), { recursive: true, mode: 0o700 });
			writeFileSync(join(root, '.config', 'muse', 'meta-api-key'), 'test-placeholder-key\n', {
				mode: 0o600
			});
			expect(admit(admissionEmberItem, intent, admissionRung)).toBeNull();
		} finally {
			vi.unstubAllEnvs();
			database.close();
		}
	}));
