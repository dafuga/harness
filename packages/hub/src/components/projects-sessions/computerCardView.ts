import { summarizeComputers } from '../../lib/factories/ComputersFactory';
import type { ComputerCard } from '../../lib/factories/ComputersFactory.types';
import type { ComputerRunRow } from './ComputersPage.types';

export const countLabel = (n: number, s: string) => `${n} ${n === 1 ? s : `${s}s`}`;
export const formatLastSeen = (ts: number | null) =>
	ts !== null && Number.isFinite(ts)
		? `Last seen ${new Date(ts).toISOString().replace('T', ' ').slice(0, 16)} UTC`
		: 'Last seen not recorded';

export function derivedSummary(list: readonly ComputerCard[], summary: string | null): string {
	return summary ?? summarizeComputers(list);
}

export function cardSubtitle(card: ComputerCard): string {
	const seen = card.seenLabel || formatLastSeen(card.lastSeenAt);
	const parts = [card.description || card.project, seen].filter(Boolean);
	return parts.join(' · ');
}

export function memoryDetailLine(card: ComputerCard): string {
	const d = card.loadDetails;
	return d?.memoryUsedGb != null && d?.memoryTotalGb != null
		? `${d.memoryUsedGb} of ${d.memoryTotalGb} GB`
		: '';
}

export function diskDetailLine(card: ComputerCard): string {
	const free = card.loadDetails?.diskFreeGb;
	return free != null ? `${Math.round(free).toLocaleString('en-GB')} GB free` : '';
}

export function idleCopy(card: ComputerCard): string {
	if (!card.online)
		return 'No readings while it is offline. It starts taking work again by itself when it is back.';
	if (card.status === 'paused') return 'Nothing runs here until you resume it.';
	return 'Nothing is running here now.';
}

export function computerRunRows(card: ComputerCard): ComputerRunRow[] {
	return [...agentRows(card.workload), ...testRows(card.workload)];
}

function agentRows(w: ComputerCard['workload']): ComputerRunRow[] {
	const rows: ComputerRunRow[] = [];
	for (const s of w.sessions)
		rows.push({
			key: `s:${s.key}`,
			title: s.title,
			sub: s.detail || (s.origin ? `From ${s.origin}` : 'Active session'),
			end: s.end ?? undefined,
			lead: 'agents'
		});
	const extraAgents = Math.max(0, w.activeAgents - w.sessions.length);
	if (extraAgents > 0)
		rows.push({
			key: 'agents',
			title: countLabel(extraAgents, 'agent'),
			sub: 'Running on this computer',
			lead: 'agents'
		});
	return rows;
}

function testRows(w: ComputerCard['workload']): ComputerRunRow[] {
	const rows: ComputerRunRow[] = [];
	for (const p of w.testParts)
		rows.push({
			key: `p:${p.id}`,
			title: p.id,
			sub: p.detail || [p.role, p.status].filter(Boolean).join(' · ') || 'Test part',
			end: p.end ?? undefined,
			lead: 'okc'
		});
	const extraTests = Math.max(0, w.activeTests - w.testParts.length);
	if (extraTests > 0)
		rows.push({
			key: 'tests',
			title: countLabel(extraTests, 'test'),
			sub: w.testSlotsLabel ? `Slots ${w.testSlotsLabel}` : 'Running',
			lead: 'okc'
		});
	return rows;
}
