import { expect, test, vi } from 'vitest';
import { fleet, hubNode, minute, peerNode } from '../../support/trackerFleetFixture';

vi.mock(
	'../../../src/services/projects-sessions/tracker-native-runtime-service/trackerWatchdogPeer',
	() => ({ readTrackerWatchdogPeer: async () => [] })
);

test('alerts Chief of Staff quickly for severe spikes and low disk with attribution', async () => {
	const nodes = fleet({ hostEffects: { watchdog: { tmux: '/bin/sh', chiefOfStaff: true } } });
	const advance = async (minutes: number) => {
		for (let passed = 0; passed < minutes; passed++) {
			nodes.clock.at += minute;
			await nodes.tick();
		}
	};
	try {
		nodes.readings[peerNode] = {
			load: [220, 180, 90],
			cpu_busy_pct: 98,
			system_groups: [
				{ pid: 100, label: 'iOS Simulator', procs: 45, cpu: 400, rss_mb: 3200 },
				{ pid: 200, label: 'Orphaned Harness test helpers', procs: 56, cpu: 350, rss_mb: 1800 }
			]
		};
		nodes.readings[hubNode] = {
			disks: [{ mount: '/System/Volumes/Data', total_gb: 1858, free_gb: 55, free_pct: 3 }],
			disk_users: [{ label: 'Codex state', used_gb: 25 }]
		};
		await advance(3);
		const alerts = nodes.hub.watchdog!.alerts();
		const mb2Alert = alerts.find(({ host }) => host === peerNode);
		const primaryAlert = alerts.find(({ host }) => host === hubNode);
		expect(mb2Alert?.reason).toContain('iOS Simulator (45 procs)');
		expect(mb2Alert?.reason).toContain('Orphaned Harness test helpers (56 procs)');
		expect(primaryAlert?.reason).toContain('Top disk: Codex state (25 GB)');
	} finally {
		nodes.close();
	}
});
