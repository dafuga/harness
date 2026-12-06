import { expect } from 'vitest';
import type { HomeLiveOverview } from '../../../reports/src/lib/projects-sessions/hub-home/homeLive.types';
import type { LinkedHome } from '../../src/services/networking-security/LinkedHomeService';
import { expectedComputerOrder } from './recordedTracker';
import type { recordedMacAnswer } from './recordedTrackerMac';

export function expectComputerDetails(
	machine: HomeLiveOverview['machines'][number] | undefined,
	remoteTitle: string
) {
	expect(machine).toMatchObject({
		agentCount: 2,
		modelProcessCount: 2,
		testRunnerCount: 3,
		reasons: ['5-min load 18 > 15 (1.5x 10 cores)', 'memory pressure is critical'],
		concurrency: {
			sessions: { current: 24, target: 24 },
			checks: { current: 3, target: 0 },
			reason: 'memory pressure is critical'
		},
		resources: {
			ramAvailableMB: 12288,
			ramTotalMB: 65536,
			memoryPressure: 'critical',
			cores: 10,
			loadOne: 3.5,
			diskFreeGB: 45.5
		},
		sessions: ['Use [redacted]', remoteTitle].map((title) => ({
			title,
			origin: 'studio-mac'
		}))
	});
}

export function expectPausedLaunch(overview: HomeLiveOverview) {
	const paused = overview.projects
		.flatMap(({ rows }) => rows)
		.find(({ itemId }) => itemId === 'paused-fixture');
	expect(paused).toMatchObject({
		status: 'open',
		state: 'blocked',
		now: 'Automatic launch paused by operator'
	});
}

export function assertLinkedOverview({
	snapshot,
	answer,
	describedId,
	update,
	utilization,
	remoteTitle,
	secret
}: {
	snapshot: LinkedHome['snapshot'];
	answer: Awaited<ReturnType<typeof recordedMacAnswer>>;
	describedId: string;
	update: { id: string; text: string; by: string; at: string };
	utilization: { actual: { cpu: number; ram: number }; target: { cpu: number; ram: number } };
	remoteTitle: string;
	secret: string;
}) {
	const live = snapshot!.liveOverview!;
	expect(live.projects).toHaveLength(answer.liveOverview.projects.length);
	expect(live.machines.find(({ name }) => name === 'harbor-mbp-2')?.utilization).toEqual(
		utilization
	);
	expect(live.forYou).toMatchObject([
		{ itemId: describedId, messages: [{ ...update, text: 'Deployment checked. [redacted]' }] }
	]);
	expect(JSON.stringify(snapshot)).not.toContain(secret);
	expect(live.machines.map(({ name }) => name)).toEqual(expectedComputerOrder);
	const overview = snapshot!.overview;
	expect(overview.status === 'ready' && overview.machines.map(({ name }) => name)).toEqual(
		expectedComputerOrder
	);
	expectComputerDetails(
		live.machines.find(({ name }) => name === 'harbor-mbp-2'),
		remoteTitle
	);
	expect(live.runningAgentCount).toBe(14);
	expectPausedLaunch(live);
}
