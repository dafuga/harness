import { expect, test, vi } from 'vitest';
import { TrackerTmuxAdapter } from '../../../src/adapters/projects-sessions/TrackerTmuxAdapter';
import { randomUUID } from 'node:crypto';
import { fleetSwapPressure, fleetSwapRecovery } from '../../support/trackerMachineFixture';
import { nativeTrackerArgs } from '../../../src/commands/projects-sessions/tracker-command/nativeTrackerRequest';
import { trackerLaunchPlacement } from '../../../src/services/projects-sessions/tracker-machine-service/trackerLaunchPlacement';
import {
	assignUnnamedLaunch,
	call,
	checkRemoteWork,
	exchangeFleetReport,
	fleet,
	fleetReport,
	hostLease,
	hubNode,
	minute,
	originRun,
	peerNode,
	signal,
	nextFleetHubReading
} from '../../support/trackerFleetFixture';

vi.mock(
	'../../../src/services/projects-sessions/tracker-native-runtime-service/trackerWatchdogPeer',
	() => ({ readTrackerWatchdogPeer: async () => [] })
);
test('both computers see each other in machines, place and status', async () => {
	const nodes = fleet();
	try {
		nodes.readings[hubNode] = {
			cores: 18,
			ram: { total_mb: 36_864, used_mb: 8192, available_mb: 28_672, available_pct: 78 }
		};
		await nodes.tick();
		expect((await nextFleetHubReading(nodes, fleetSwapPressure)).status).toBe('overloaded');
		const recovered = await nextFleetHubReading(nodes, fleetSwapRecovery);
		expect(recovered).toMatchObject({ status: 'ok', reasons: [], age_s: 0 });
		for (const runtime of [nodes.hub, nodes.peer]) {
			const { data, text } = await call(runtime, ['machines']);
			expect(
				data.map(({ node, status }: { node: string; status: string }) => [node, status])
			).toEqual([
				[hubNode, 'ok'],
				['dcnuc3', 'offline'],
				['grok-box', 'offline'],
				[peerNode, 'ok']
			]);
			expect(text).toContain('harbor-mbp-2  OK  (runner)');
			expect(data.find(({ node }: { node: string }) => node === peerNode).utilization).toEqual({
				actual: { cpu: 5, ram: 25 },
				target: { cpu: 80, ram: 75 }
			});
			const placed = await call(runtime, ['place', '--kind', 'claude']);
			expect(placed.data.recommended).toBe(peerNode);
			expect(placed.text).toContain('use harbor-mbp-2 (claude, needs 2 GB)');
			const heavy = await call(runtime, ['place', '--kind', 'build']);
			expect(heavy.data).toMatchObject({ recommended: hubNode, needs_cores: 5, needs_ram_gb: 4 });
		}
		const detail = await call(nodes.hub, ['machines', 'mb2', '--hours', '1']);
		expect(detail.data.history.length).toBeGreaterThan(0);
		expect(detail.text).toContain('history:');
		expect((await call(nodes.hub, ['machines', 'nowhere'])).status).toBe(404);
		expect((await call(nodes.hub, ['place', '--kind', 'gpu'])).status).toBe(400);
		expect(() => nativeTrackerArgs(['machines', '--hours', '2'])).toThrow('usage');
		await checkRemoteWork(nodes);
	} finally {
		nodes.close();
	}
});

test('raises one Chief of Staff alert for a sustained overload and closes it when calm', async () => {
	const nodes = fleet({
		// Never run here. A CI runner's own Node binary may be writable by others and is refused.
		hostEffects: { watchdog: { tmux: '/bin/sh', chiefOfStaff: true } }
	});
	const advance = async (minutes: number) => {
		for (let passed = 0; passed < minutes; passed++) {
			nodes.clock.at += minute;
			await nodes.tick();
		}
	};
	const items = async () => (await call(nodes.hub, ['list', '--status', 'all'])).data;
	try {
		nodes.readings[peerNode] = {
			load: [30, 30, 30],
			top_cpu: [
				{
					kind: 'claude',
					pid: 7,
					label: 'claude in tmux:auto-a-r1',
					procs: 3,
					cpu: 800,
					rss_mb: 900
				}
			]
		};
		await advance(9);
		expect(await items()).toEqual([]);
		await advance(4);
		const [raised, ...others] = await items();
		expect(others).toEqual([]);
		expect(raised).toMatchObject({
			title: 'Computer overloaded: harbor-mbp-2',
			needs_daniel: false,
			auto: null
		});
		const [alert] = nodes.hub.watchdog!.alerts();
		expect(alert).toMatchObject({ kind: 'overload', host: peerNode });
		expect(alert.reason).toContain('Heaviest: claude in tmux:auto-a-r1');
		expect(alert.reason).toContain(`Suggested move: claude in tmux:auto-a-r1 to ${hubNode}`);
		nodes.readings[peerNode] = {};
		await advance(13);
		expect(await items()).toMatchObject([{ status: 'done' }]);
		expect(nodes.hub.watchdog!.alerts()).toEqual([]);
	} finally {
		nodes.close();
	}
});

test('a peer that stops reporting loses its due-start grant and alerts Chief of Staff once', async () => {
	const nodes = fleet({ hostEffects: { watchdog: { tmux: '/bin/sh', chiefOfStaff: true } } });
	const scan = vi
		.spyOn(TrackerTmuxAdapter.prototype, 'scan')
		.mockImplementation(async (_, names) => (names?.test('cos') ? [{} as never] : []));
	const nudge = vi.spyOn(TrackerTmuxAdapter.prototype, 'nudge').mockResolvedValue(true);
	const clock = vi.spyOn(Date, 'now').mockImplementation(() => nodes.clock.at);
	try {
		expect(nodes.hub.machines.peerStartHold(peerNode)).toBeNull();
		await nodes.tick();
		expect(nodes.hub.machines.peerStartHold(peerNode)).toBeNull();
		const claim = { run: originRun(nodes.peer), lease: randomUUID(), host: hubNode, kind: 'ssh' };
		const nucLease = { ...claim, lease: randomUUID(), host: 'dcnuc3' };
		expect((await hostLease(nodes.peer, 'POST', nucLease)).status).toBe(200);
		expect((await hostLease(nodes.peer, 'DELETE', nucLease)).status).toBe(200);
		expect((await hostLease(nodes.peer, 'POST', claim)).status).toBe(200);
		await nodes.tick();
		expect((await call(nodes.hub, ['machines', 'mac'])).data.remote_runs).toBe(1);
		expect((await hostLease(nodes.peer, 'DELETE', claim)).status).toBe(200);
		await nodes.tick();
		expect((await call(nodes.hub, ['machines', 'mac'])).data.remote_runs).toBe(0);
		await exchangeFleetReport(nodes, fleetReport(nodes, peerNode, ['harbor']));
		nodes.clock.at += 3 * minute;
		expect(nodes.hub.machines.peerStartHold(peerNode)).toBe('no fresh machine sample');
		expect(nodes.hub.watchdog!.alerts()).toEqual([]);
		nodes.clock.at += minute;
		await nodes.hub.watchdog!.tick(signal);
		expect(nodes.hub.watchdog!.alerts()).toMatchObject([
			{ host: peerNode, kind: 'stale-dispatch-heartbeat' }
		]);
		expect(nudge).toHaveBeenCalledExactlyOnceWith(
			expect.objectContaining({ message: expect.stringContaining(peerNode) }),
			signal
		);
		nodes.clock.at += minute;
		await nodes.hub.watchdog!.tick(signal);
		expect(nudge).toHaveBeenCalledTimes(1);
		await exchangeFleetReport(nodes, fleetReport(nodes, peerNode, ['harbor']));
		expect(nodes.hub.watchdog!.alerts()).toEqual([]);
		nodes.readings[peerNode] = { load: [23, 23, 5] };
		await nodes.tick();
		expect(nodes.hub.machines.peerStartHold(peerNode)).toBeNull();
	} finally {
		clock.mockRestore();
		nudge.mockRestore();
		scan.mockRestore();
		nodes.close();
	}
});

test('--computer auto picks the computer whose launcher maps the project', async () => {
	const nodes = fleet({
		planLaunch: (fields) => ({
			...fields,
			computer: fields.computer ?? hubNode,
			launch_target: fields.computer ?? hubNode
		})
	});
	try {
		await nodes.tick();
		const add = async (title: string, ...extra: string[]) =>
			(await call(nodes.hub, ['add', title, '--auto', '--force', ...extra])).data;
		const busy = fleetReport(nodes, peerNode, ['harbor']);
		busy.resources.load = [23, 23, 5];
		await exchangeFleetReport(nodes, busy);
		const harbor = ['--agent', 'harbor'];
		expect(await add('Fix auto launch', ...harbor, '--computer', 'auto')).toMatchObject({
			computer: peerNode
		});
		expect(
			await add('Fix unmapped launch', '--agent', 'unmapped', '--computer', 'auto')
		).toMatchObject({ computer: 'auto' });
		expect(await add('Fix unnamed launch', ...harbor)).toMatchObject({ computer: peerNode });
		expect(await add('Fix explicit launch', ...harbor, '--computer', hubNode)).toMatchObject({
			computer: hubNode
		});
		expect(
			await add('Open Chrome to inspect a page', ...harbor, '--computer', 'auto')
		).toMatchObject({ computer: hubNode });
	} finally {
		nodes.close();
	}
});

test.each([
	['Update a README', 1, 19, peerNode],
	['Update a README', 10, 1, null],
	['Run the full build', 1, 19, null],
	['Run the full build', 0, 19, peerNode],
	['Open Chrome to inspect a page', 0, 19, null]
])(
	'the hub assigns unnamed work by workload and slots (%s, %i vs %i)',
	async (title, primarySlots, peerSlots, target) => {
		const shown = await assignUnnamedLaunch(title, primarySlots, peerSlots);
		expect(shown).toMatchObject({ computer: target, launch_target: target });
		if (target) expect(shown.notes_log.at(-1).text).toContain(`auto-launch: assigned to ${target}`);
	}
);

test('places approved build jobs by project, compute and freshness without choosing a session', async () => {
	const nodes = fleet();
	try {
		await nodes.tick();
		const peer = fleetReport(nodes, peerNode, ['harbor']);
		const hub = fleetReport(nodes, hubNode, ['unrelated']);
		await exchangeFleetReport(nodes, peer);
		const view = {
			machines: nodes.hub.machines,
			samples: () => [hub, peer],
			now: () => nodes.clock.at
		};
		const place = (
			reserved = new Map<string, { cores: number; ramGB: number; sessions: number }>()
		) =>
			trackerLaunchPlacement(
				{ project: 'harbor', title: 'Open Chrome to inspect a page' },
				view,
				reserved,
				{ job: 'build' }
			);
		expect(place()).toMatchObject({ node: peerNode, demand: { cores: 5, ramGB: 4 } });
		expect(place(new Map([[peerNode, { cores: 0, ramGB: 100, sessions: 0 }]]))).toBeUndefined();
		expect(place(new Map([[peerNode, { cores: 100, ramGB: 0, sessions: 0 }]]))).toBeUndefined();
		nodes.clock.at += 3 * minute;
		const replacement = fleetReport(nodes, hubNode, ['harbor']);
		Object.assign(hub, replacement);
		await nodes.hub.telemetry!(signal);
		expect(place()).toMatchObject({ node: hubNode });
		expect(nodes.hub.store.database.prepare('SELECT id FROM runs').all()).toEqual([]);
	} finally {
		nodes.close();
	}
});
