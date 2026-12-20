import type {
	ComputerCard,
	ComputerLoadMetrics,
	ComputerModeAction,
	ComputerModeDecision,
	ComputerModeErrorCode,
	ComputerModeIntent,
	ComputerOperatingMode,
	ComputerProjectionRow,
	ComputersClientOptions,
	ComputersListResult,
	ComputerStatusLabel,
	ComputerWorkloadSummary
} from './ComputersFactory.types';

export const LOAD_WARNING_THRESHOLD = 85;

const pct = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const normalizeLoad = (row: ComputerProjectionRow): ComputerLoadMetrics =>
	!row.online || row.status === 'offline'
		? { cpu: null, memory: null, disk: null }
		: { cpu: pct(row.load?.cpu), memory: pct(row.load?.memory), disk: pct(row.load?.disk) };
const findWarningMetrics = (load: ComputerLoadMetrics) =>
	(['cpu', 'memory', 'disk'] as const).filter(
		(k) => load[k] !== null && load[k]! >= LOAD_WARNING_THRESHOLD
	);

export function determineAvailability(row: ComputerProjectionRow) {
	if (!row.online || row.status === 'offline')
		return { status: 'offline' as const, statusLabel: 'Offline', takesWork: false };
	if (row.mode === 'paused' || row.status === 'paused')
		return { status: 'paused' as const, statusLabel: 'Paused', takesWork: false };
	if (row.mode === 'draining' || row.status === 'draining')
		return { status: 'draining' as const, statusLabel: 'Draining', takesWork: false };
	return { status: 'online' as const, statusLabel: 'Online', takesWork: true };
}

export function projectWhatRuns(row: ComputerProjectionRow): ComputerWorkloadSummary {
	const used = row.testSlots?.used ?? row.activeTests;
	const limit = row.testSlots?.limit;
	return {
		computerId: row.id,
		activeAgents: row.activeAgents,
		activeTests: row.activeTests,
		testSlotsLabel: limit == null ? `${used}` : `${used} / ${limit}`,
		testParts: [...row.testParts],
		timersOwned: [...row.timersOwned]
	};
}

function actionsForState(
	status: ComputerStatusLabel,
	mode: ComputerOperatingMode
): ComputerModeAction[] {
	if (status === 'offline') return [];
	if (mode === 'paused') return ['resume'];
	if (mode === 'draining') return ['pause', 'resume'];
	return ['drain', 'pause'];
}

export function assembleComputerCards(rows: readonly ComputerProjectionRow[]): ComputerCard[] {
	return rows.map((row) => {
		const avail = determineAvailability(row);
		const load = normalizeLoad(row);
		return {
			id: row.id,
			project: row.project,
			status: avail.status,
			statusLabel: avail.statusLabel,
			mode: row.mode,
			revision: row.revision,
			online: row.online && avail.status !== 'offline',
			takesWork: avail.takesWork,
			lastSeenAt: row.lastSeenAt,
			load,
			workload: projectWhatRuns(row),
			availableActions: actionsForState(avail.status, row.mode),
			warningMetrics: findWarningMetrics(load)
		};
	});
}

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

export function prepareControlIntent(
	card: Pick<ComputerCard, 'id' | 'project' | 'revision' | 'availableActions'>,
	action: ComputerModeAction,
	requestId: string = crypto.randomUUID()
):
	| { ok: true; intent: ComputerModeIntent }
	| { ok: false; code: ComputerModeErrorCode; error: string } {
	if (!card.project)
		return { ok: false, code: 'UNAUTHORIZED', error: 'Computer is missing a project scope.' };
	if (!card.availableActions.includes(action))
		return {
			ok: false,
			code: 'INVALID_REQUEST',
			error: `Action "${action}" is unavailable for this computer right now.`
		};
	return {
		ok: true,
		intent: {
			computerId: card.id,
			project: card.project,
			mode: action,
			revision: card.revision,
			requestId
		}
	};
}

function readErrorPayload(body: unknown, status: number): ComputerModeDecision {
	const rec = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
	const mode =
		rec.mode === 'active' || rec.mode === 'draining' || rec.mode === 'paused'
			? rec.mode
			: undefined;
	return {
		ok: false,
		status,
		code:
			typeof rec.code === 'string' ? (rec.code as ComputerModeErrorCode) : 'PAUSE_NOT_DELIVERED',
		error: typeof rec.error === 'string' ? rec.error : 'Mode change could not be delivered.',
		mode,
		revision: typeof rec.revision === 'number' ? rec.revision : undefined
	};
}

function listUrl(baseUrl: string, project?: string): string {
	const root = baseUrl.replace(/\/$/, '');
	const trimmed = project?.trim();
	return `${root}/api/computers${trimmed ? `?project=${encodeURIComponent(trimmed)}` : ''}`;
}

function toListResult(ok: boolean, body: unknown): ComputersListResult {
	const rec = (body && typeof body === 'object' ? body : {}) as {
		ok?: boolean;
		computers?: ComputerProjectionRow[];
		code?: ComputerModeErrorCode;
		error?: string;
	};
	if (!ok || !rec.ok || !Array.isArray(rec.computers)) {
		const code = rec.code ?? 'UNAUTHORIZED';
		const message = rec.error ?? 'Could not load computers.';
		return { ok: false, computers: [], counts: countByStatus([]), error: { code, message } };
	}
	const computers = assembleComputerCards(rec.computers);
	return { ok: true, computers, counts: countByStatus(computers) };
}

export async function fetchComputers(
	options: ComputersClientOptions = {},
	project?: string
): Promise<ComputersListResult> {
	const fetcher = options.fetcher ?? fetch;
	try {
		const res = await fetcher(listUrl(options.baseUrl ?? '', project), {
			method: 'GET',
			headers: { accept: 'application/json' }
		});
		return toListResult(res.ok, await res.json().catch(() => null));
	} catch {
		return {
			ok: false,
			computers: [],
			counts: countByStatus([]),
			error: { code: 'COMPUTER_OFFLINE', message: 'Could not reach the Hub server.' }
		};
	}
}

export async function sendComputerModeIntent(
	intent: ComputerModeIntent,
	options: ComputersClientOptions = {}
): Promise<ComputerModeDecision> {
	const fetcher = options.fetcher ?? fetch;
	const root = (options.baseUrl ?? '').replace(/\/$/, '');
	const url = `${root}/api/computers/${encodeURIComponent(intent.computerId)}/mode`;
	try {
		const res = await fetcher(url, {
			method: 'POST',
			headers: { 'content-type': 'application/json', accept: 'application/json' },
			body: JSON.stringify({
				mode: intent.mode,
				project: intent.project,
				revision: intent.revision,
				requestId: intent.requestId
			})
		});
		const body = await res.json().catch(() => null);
		return res.ok ? (body as ComputerModeDecision) : readErrorPayload(body, res.status);
	} catch {
		return {
			ok: false,
			status: 0,
			code: 'PAUSE_NOT_DELIVERED',
			error: 'Mode change did not reach the computer. Showing its last confirmed state.'
		};
	}
}
