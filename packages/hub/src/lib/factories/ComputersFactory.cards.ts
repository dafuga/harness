import type {
	ComputerCard,
	ComputerLoadMetrics,
	ComputerModeAction,
	ComputerOperatingMode,
	ComputerProjectionRow,
	ComputerStatusLabel,
	ComputerWorkloadSummary,
	HomeComputerInput
} from './ComputersFactory.types';

export const LOAD_WARNING_THRESHOLD = 85;
const plural = (n: number, w: string) => `${n} ${n === 1 ? w : `${w}s`}`;
const pct = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const leftOn = (r: Pick<ComputerProjectionRow, 'activeTests' | 'activeAgents'>) =>
	r.activeTests + r.activeAgents;
const normalizeLoad = (r: ComputerProjectionRow): ComputerLoadMetrics =>
	!r.online || r.status === 'offline'
		? { cpu: null, memory: null, disk: null }
		: { cpu: pct(r.load?.cpu), memory: pct(r.load?.memory), disk: pct(r.load?.disk) };
const warnMetrics = (load: ComputerLoadMetrics) =>
	(['cpu', 'memory', 'disk'] as const).filter(
		(k) => load[k] !== null && load[k]! >= LOAD_WARNING_THRESHOLD
	);
export function actionLabel(action: ComputerModeAction, status: ComputerStatusLabel): string {
	if (action === 'drain') return 'Drain';
	if (action === 'resume') return 'Resume';
	return status === 'draining' ? 'Pause now' : 'Pause';
}
export const slotLineFor = (used: number, limit: number | null) =>
	limit == null
		? `${plural(used, 'test slot')} in use`
		: `${used} of ${plural(limit, 'test slot')} in use`;

export function determineAvailability(row: ComputerProjectionRow) {
	if (!row.online || row.status === 'offline')
		return { status: 'offline' as const, statusLabel: 'Offline', takesWork: false };
	if (row.mode === 'paused' || row.status === 'paused')
		return { status: 'paused' as const, statusLabel: 'Paused', takesWork: false };
	if (row.mode === 'draining' || row.status === 'draining')
		return {
			status: 'draining' as const,
			statusLabel: `Draining, ${leftOn(row)} left`,
			takesWork: false
		};
	return { status: 'online' as const, statusLabel: 'Online', takesWork: true };
}

export function projectWhatRuns(row: ComputerProjectionRow): ComputerWorkloadSummary {
	const used = row.testSlots?.used ?? row.activeTests;
	const limit = row.testSlots?.limit ?? null;
	return {
		computerId: row.id,
		activeAgents: row.activeAgents,
		activeTests: row.activeTests,
		testSlots: { used, limit },
		testSlotsLabel: limit == null ? `${used}` : `${used} / ${limit}`,
		testParts: [...row.testParts],
		timersOwned: [...row.timersOwned],
		sessions: row.sessions ? [...row.sessions] : []
	};
}

function actionsForState(s: ComputerStatusLabel, m: ComputerOperatingMode): ComputerModeAction[] {
	if (s === 'offline') return [];
	if (m === 'paused') return ['resume'];
	if (m === 'draining') return ['resume', 'pause'];
	return ['drain', 'pause'];
}

export function assembleComputerCards(rows: readonly ComputerProjectionRow[]): ComputerCard[] {
	return rows.map((row) => {
		const a = determineAvailability(row);
		const load = normalizeLoad(row);
		const workload = projectWhatRuns(row);
		return {
			id: row.id,
			project: row.project,
			status: a.status,
			statusLabel: a.statusLabel,
			mode: row.mode,
			revision: row.revision,
			online: row.online && a.status !== 'offline',
			takesWork: a.takesWork,
			lastSeenAt: row.lastSeenAt,
			load,
			loadDetails: a.status === 'offline' ? undefined : row.loadDetails,
			description: row.description ?? null,
			seenLabel: row.seenLabel ?? null,
			system: row.system ?? null,
			reasons: row.reasons ? [...row.reasons] : undefined,
			leftCount: leftOn(row),
			slotLine: slotLineFor(workload.testSlots.used, workload.testSlots.limit),
			canControl: a.status !== 'offline' && Boolean(row.project),
			workload,
			availableActions: actionsForState(a.status, row.mode),
			warningMetrics: warnMetrics(load)
		};
	});
}

function ramReading(r: HomeComputerInput['resources']) {
	const hasRam = r?.ramTotalMB != null && r.ramAvailableMB != null && r.ramTotalMB > 0;
	const totalGb = r?.ramTotalMB != null ? Math.round(r.ramTotalMB / 1024) : null;
	if (!hasRam) return { ramPct: null, usedGb: null, totalGb };
	const used = r!.ramTotalMB! - r!.ramAvailableMB!;
	return {
		ramPct: Math.round((used / r!.ramTotalMB!) * 100),
		usedGb: Math.round(used / 1024),
		totalGb
	};
}

function homeLoad(m: HomeComputerInput, ramPct: number | null): ComputerLoadMetrics {
	if (m.status === 'offline') return { cpu: null, memory: null, disk: null };
	return {
		cpu: m.utilization?.actual.cpu ?? null,
		memory: m.utilization?.actual.ram ?? ramPct,
		disk: null
	};
}

function homeSystem(cores: number | undefined, totalGb: number | null): string | null {
	if (!cores) return null;
	return [plural(cores, 'core'), totalGb ? `${totalGb} GB` : ''].filter(Boolean).join(', ');
}

function toProjectionRow(m: HomeComputerInput, ts: number | null): ComputerProjectionRow {
	const online = m.status !== 'offline';
	const ram = ramReading(m.resources);
	const tests = m.testRunnerCount ?? 0;
	const details = online
		? {
				memoryUsedGb: ram.usedGb,
				memoryTotalGb: ram.totalGb,
				diskFreeGb: m.resources?.diskFreeGB ?? null
			}
		: undefined;
	return {
		id: m.name,
		project: null,
		status: online ? 'online' : 'offline',
		mode: 'active',
		revision: 0,
		online,
		// The snapshot only confirms contact for machines that are online.
		lastSeenAt: online ? ts : null,
		load: homeLoad(m, ram.ramPct),
		loadDetails: details,
		system: homeSystem(m.resources?.cores, ram.totalGb),
		reasons: m.reasons,
		sessions: m.sessions,
		activeAgents: m.agentCount ?? m.sessions?.length ?? 0,
		activeTests: tests,
		testSlots: { used: tests, limit: null },
		testParts: [],
		timersOwned: []
	};
}

export const fromHomeComputers = (machines: readonly HomeComputerInput[], readAt?: string | null) =>
	assembleComputerCards(
		machines.map((m) =>
			toProjectionRow(m, readAt && Number.isFinite(Date.parse(readAt)) ? Date.parse(readAt) : null)
		)
	);

export function countByStatus(cards: readonly ComputerCard[]): Record<ComputerStatusLabel, number> {
	const counts: Record<ComputerStatusLabel, number> = {
		online: 0,
		draining: 0,
		paused: 0,
		offline: 0
	};
	for (const card of cards) counts[card.status] += 1;
	return counts;
}

export function summarizeComputers(cards: readonly ComputerCard[]): string {
	const on = cards.filter((c) => c.online);
	const used = on.reduce((sum, c) => sum + c.workload.testSlots.used, 0);
	const allLim = on.length > 0 && on.every((c) => c.workload.testSlots.limit !== null);
	if (allLim) {
		const total = on.reduce((sum, c) => sum + (c.workload.testSlots.limit ?? 0), 0);
		return `${on.length} online · ${cards.length - on.length} offline · ${used} of ${total} test slots in use`;
	}
	return `${on.length} online · ${cards.length - on.length} offline · ${plural(used, 'test')} running`;
}
