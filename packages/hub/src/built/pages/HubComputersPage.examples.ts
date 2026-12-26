import { assembleComputerCards, summarizeComputers } from '../../lib/factories/ComputersFactory';
import type { ComputerCard } from '../../lib/factories/ComputersFactory.types';

export interface ComputerRunRow {
	key: string;
	title: string;
	sub: string;
	end?: string;
	lead: 'agents' | 'okc';
}

export const countLabel = (n: number, s: string) => `${n} ${n === 1 ? s : `${s}s`}`;
export function formatLastSeen(ts: number | null, now = Date.now()): string {
	const seen = new Date(ts ?? NaN);
	if (ts === null || !Number.isFinite(seen.getTime())) return 'Last seen not recorded';
	const today = new Date(now);
	const seconds = Math.floor((now - ts) / 1000);
	const time = seen.toTimeString().slice(0, 5);
	if (seconds >= 0 && seconds < 10) return 'Seen just now';
	if (seen.toDateString() === today.toDateString() && seconds >= 0) {
		if (seconds < 60) return `Seen ${seconds} seconds ago`;
		if (seconds < 3600) return `Seen ${countLabel(Math.floor(seconds / 60), 'minute')} ago`;
		return `Last seen today ${time}`;
	}
	today.setDate(today.getDate() - 1);
	if (seen.toDateString() === today.toDateString()) return `Last seen yesterday ${time}`;
	return `Last seen ${seen.toLocaleDateString('en-GB')} ${time}`;
}

export function derivedSummary(list: readonly ComputerCard[], summary: string | null): string {
	return summary ?? summarizeComputers(list);
}

export function cardSubtitle(card: ComputerCard, now = Date.now()): string {
	const seen = card.seenLabel || formatLastSeen(card.lastSeenAt, now);
	const parts = [card.description?.trim(), seen].filter(Boolean);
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
	if (!card.online) return [];
	const rows: ComputerRunRow[] = [];
	const w = card.workload;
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

export const computersPageExample: { computers: ComputerCard[]; summary: string } = {
	summary: '3 online · 1 offline · 6 of 12 test slots in use',
	computers: assembleComputerCards([
		{
			id: 'daniel-primary-mbp',
			project: 'harness',
			description: 'Main Mac, runs the Hub itself',
			seenLabel: 'Seen just now',
			system: 'macOS, 14 cores, 64 GB',
			status: 'online',
			mode: 'active',
			revision: 4,
			online: true,
			lastSeenAt: 1797762855000,
			load: { cpu: 58, memory: 64, disk: 69 },
			loadDetails: { memoryUsedGb: 41, memoryTotalGb: 64, diskFreeGb: 610 },
			activeAgents: 2,
			activeTests: 2,
			testSlots: { used: 2, limit: 4 },
			sessions: [
				{
					key: 'des',
					title: 'Hub Designer',
					detail: 'Prototype of every Hub page',
					end: 'Opus 5.5'
				},
				{ key: 'arc', title: 'Architect', detail: 'Mapping pages to factories', end: 'Astra' }
			],
			testParts: [
				{
					id: 'Every Hub page, three sizes',
					detail: 'Owns Tasks, Projects, Task card',
					end: '6 min'
				},
				{
					id: 'Contracts match the code',
					detail: 'Owns Pages, components and factories',
					end: '2 min'
				}
			],
			timersOwned: []
		},
		{
			id: 'harbor-mbp-2',
			project: 'harness',
			description: 'Second Mac, runs heavy checks',
			seenLabel: 'Seen just now',
			system: 'macOS, 16 cores, 128 GB',
			status: 'online',
			mode: 'active',
			revision: 4,
			online: true,
			lastSeenAt: 1797762855000,
			load: { cpu: 91, memory: 81, disk: 63 },
			loadDetails: { memoryUsedGb: 104, memoryTotalGb: 128, diskFreeGb: 1485 },
			activeAgents: 2,
			activeTests: 4,
			testSlots: { used: 4, limit: 6 },
			sessions: [
				{
					key: 'nud',
					title: 'Nudge Maintainer',
					detail: 'Fixing the remaining security findings',
					end: 'Opus 5.5'
				},
				{
					key: 'bfq',
					title: 'BuildFlexity QA',
					detail: 'Reading the QA checklist results',
					end: 'Ember'
				}
			],
			testParts: [
				{ id: 'Sign-in security checks', detail: 'Owns Sign-in and accounts', end: '11 min' },
				{
					id: '189 files on a slow connection',
					detail: 'Owns Downloads and sync, Offline downloads',
					end: '8 min'
				},
				{
					id: 'QA checklist on an iPhone simulator',
					detail: 'Owns QA checklist, One check',
					end: '4 min'
				},
				{ id: 'Reminder calls, 20 at once', detail: 'Owns Places and records calls', end: '1 min' }
			],
			timersOwned: []
		},
		{
			id: 'greymass-nuc',
			project: 'harness',
			description: 'Small server, runs background work',
			seenLabel: 'Seen 20 seconds ago',
			system: 'Linux, 8 cores, 32 GB',
			status: 'online',
			mode: 'active',
			revision: 2,
			online: true,
			lastSeenAt: 1797762840000,
			load: { cpu: 12, memory: 28, disk: 44 },
			loadDetails: { memoryUsedGb: 9, memoryTotalGb: 32, diskFreeGb: 270 },
			activeAgents: 0,
			activeTests: 0,
			testSlots: { used: 0, limit: 2 },
			sessions: [],
			testParts: [],
			timersOwned: []
		},
		{
			id: 'spare-mac-mini',
			project: 'harness',
			description: 'Spare Mac, for iPhone builds',
			seenLabel: 'Last seen yesterday 22:14',
			system: 'macOS, 8 cores, 16 GB',
			status: 'offline',
			mode: 'active',
			revision: 1,
			online: false,
			lastSeenAt: 1797750000000,
			load: { cpu: 0, memory: 0, disk: 0 },
			loadDetails: { memoryUsedGb: 0, memoryTotalGb: 16, diskFreeGb: 0 },
			activeAgents: 0,
			activeTests: 0,
			testSlots: { used: 0, limit: 2 },
			sessions: [],
			testParts: [],
			timersOwned: []
		}
	])
};
