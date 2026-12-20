import { assembleComputerCards } from '../../lib/factories/ComputersFactory';
import type { ComputerCard } from '../../lib/factories/ComputersFactory.types';

export const countLabel = (n: number, s: string) => `${n} ${n === 1 ? s : `${s}s`}`;
export const formatLastSeen = (ts: number | null) =>
	ts !== null && Number.isFinite(ts)
		? `Last seen ${new Date(ts).toISOString().replace('T', ' ').slice(0, 16)} UTC`
		: 'Last seen not recorded';
export function derivedSummary(list: readonly ComputerCard[], summary: string | null): string {
	if (summary) return summary;
	const c = { online: 0, draining: 0, paused: 0, offline: 0 };
	for (const item of list) c[item.status] += 1;
	return `${c.online} online · ${c.draining} draining · ${c.paused} paused · ${c.offline} offline`;
}
export function workloadLine(card: ComputerCard): string {
	const parts = [
		countLabel(card.workload.activeAgents, 'agent'),
		countLabel(card.workload.activeTests, 'test'),
		`Slots ${card.workload.testSlotsLabel}`
	];
	if (card.workload.testParts.length > 0)
		parts.push(`Parts: ${card.workload.testParts.map((p) => p.id).join(', ')}`);
	if (card.workload.timersOwned.length > 0)
		parts.push(`Timers: ${card.workload.timersOwned.join(', ')}`);
	return parts.join(' · ');
}

export function availabilityHint(card: ComputerCard): string {
	if (card.status === 'offline') return formatLastSeen(card.lastSeenAt);
	if (card.status === 'paused') return 'Takes no new work';
	if (card.status === 'draining') return 'Finishing current work';
	return 'Takes new work';
}

export const computersPageExample: { computers: ComputerCard[]; summary: string } = {
	summary: '1 online · 1 draining · 1 paused · 1 offline',
	computers: assembleComputerCards([
		{
			id: 'daniel-primary-mbp',
			project: 'harness',
			status: 'online',
			mode: 'active',
			revision: 4,
			online: true,
			lastSeenAt: 1797762855000,
			load: { cpu: 42, memory: 88, disk: 85 },
			activeAgents: 3,
			activeTests: 1,
			testSlots: { used: 1, limit: 2 },
			testParts: [{ id: 'hub-e2e', role: 'browser', status: 'running' }],
			timersOwned: ['watchdog-tick']
		},
		{
			id: 'dcnuc3',
			project: 'harness',
			status: 'draining',
			mode: 'draining',
			revision: 7,
			online: true,
			lastSeenAt: 1797762850000,
			load: { cpu: 64, memory: 28, disk: 71 },
			activeAgents: 1,
			activeTests: 1,
			testSlots: { used: 1, limit: 3 },
			testParts: [{ id: 'unit-suite', role: 'worker', status: 'running' }],
			timersOwned: []
		},
		{
			id: 'grok-box',
			project: 'harness',
			status: 'paused',
			mode: 'paused',
			revision: 2,
			online: true,
			lastSeenAt: 1797762840000,
			load: { cpu: 12, memory: 22, disk: 46 },
			activeAgents: 0,
			activeTests: 0,
			testSlots: { used: 0, limit: 2 },
			testParts: [],
			timersOwned: []
		},
		{
			id: 'harbor-mbp-2',
			project: 'harness',
			status: 'offline',
			mode: 'active',
			revision: 1,
			online: false,
			lastSeenAt: 1797750000000,
			load: { cpu: 99, memory: 99, disk: 99 },
			activeAgents: 0,
			activeTests: 0,
			testSlots: { used: 0, limit: null },
			testParts: [],
			timersOwned: []
		}
	])
};
