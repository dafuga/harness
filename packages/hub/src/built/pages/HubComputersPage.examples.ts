import { assembleComputerCards, summarizeComputers } from '../../lib/factories/ComputersFactory';
import type { ComputerCard } from '../../lib/factories/ComputersFactory.types';

export interface ComputerRunRow {
	key: string;
	title: string;
	sub: string;
	end?: string;
}

export const countLabel = (n: number, s: string) => `${n} ${n === 1 ? s : `${s}s`}`;
export const formatLastSeen = (ts: number | null) =>
	ts !== null && Number.isFinite(ts)
		? `Last seen ${new Date(ts).toISOString().replace('T', ' ').slice(0, 16)} UTC`
		: 'Last seen not recorded';

export function derivedSummary(list: readonly ComputerCard[], summary: string | null): string {
	return summary ?? summarizeComputers(list);
}

export function cardSubtitle(card: ComputerCard): string {
	const parts = [card.description || card.project, formatLastSeen(card.lastSeenAt)].filter(Boolean);
	return parts.join(' · ');
}

export function loadDetailLine(card: ComputerCard): string {
	const d = card.loadDetails;
	if (!d) return '';
	const parts: string[] = [];
	if (d.memoryUsedGb != null && d.memoryTotalGb != null)
		parts.push(`${d.memoryUsedGb} of ${d.memoryTotalGb} GB memory`);
	if (d.diskFreeGb != null)
		parts.push(`${Math.round(d.diskFreeGb).toLocaleString('en-GB')} GB free`);
	return parts.join(' · ');
}

export function idleCopy(card: ComputerCard): string {
	if (!card.online)
		return 'No readings while it is offline. It starts taking work again by itself when it is back.';
	if (card.status === 'paused') return 'Nothing runs here until you resume it.';
	return 'Nothing is running here now.';
}

export function computerRunRows(card: ComputerCard): ComputerRunRow[] {
	const rows: ComputerRunRow[] = [];
	const w = card.workload;
	for (const s of w.sessions)
		rows.push({
			key: `s:${s.key}`,
			title: s.title,
			sub: s.origin ? `From ${s.origin}` : 'Active session'
		});
	const extraAgents = Math.max(0, w.activeAgents - w.sessions.length);
	if (extraAgents > 0)
		rows.push({
			key: 'agents',
			title: countLabel(extraAgents, 'agent'),
			sub: 'Running on this computer'
		});
	for (const p of w.testParts)
		rows.push({
			key: `p:${p.id}`,
			title: p.id,
			sub: [p.role, p.status].filter(Boolean).join(' · ') || 'Test part'
		});
	const extraTests = Math.max(0, w.activeTests - w.testParts.length);
	if (extraTests > 0)
		rows.push({
			key: 'tests',
			title: countLabel(extraTests, 'test'),
			sub: w.testSlotsLabel ? `Slots ${w.testSlotsLabel}` : 'Running'
		});
	for (const t of w.timersOwned) rows.push({ key: `t:${t}`, title: t, sub: 'Repeating job timer' });
	return rows;
}

export const computersPageExample: { computers: ComputerCard[]; summary: string } = {
	summary: '3 online · 1 offline · 2 of 7 test slots in use',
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
