import type {
	ComputerCard,
	ComputerModeAction,
	ComputerModeDecision,
	ComputerModeErrorCode,
	ComputerModeIntent,
	ComputerProjectionRow,
	ComputersClientOptions,
	ComputersListError,
	ComputersListResult
} from './ComputersFactory.types';
import { assembleComputerCards, countByStatus } from './ComputersFactory.cards';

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

const ERROR_TEXT: Record<ComputerModeErrorCode, string> = {
	UNAUTHORIZED: 'You do not have access to computers.',
	REVOKED_KEY: 'Your access key is no longer valid. Sign in again.',
	UNKNOWN_COMPUTER: 'That computer is no longer registered.',
	INVALID_REQUEST: 'That action is not available right now.',
	IDEMPOTENCY_CONFLICT: 'That request conflicted with an earlier change. Try again.',
	REVISION_CONFLICT: 'This computer changed. Refreshing its state.',
	COMPUTER_DRAINING: 'This computer is draining and takes no new work.',
	COMPUTER_PAUSED: 'This computer is paused.',
	PAUSE_NOT_DELIVERED: 'Could not reach that computer. Showing its last confirmed state.',
	COMPUTER_OFFLINE: 'Could not reach the computers service.'
};
export const isGatewayUnavailable = (err?: ComputersListError | null) =>
	err?.status === 503 && err.code === 'COMPUTER_OFFLINE';
export const isAuthDenied = (err?: ComputersListError | null) =>
	err?.status === 401 ||
	err?.status === 403 ||
	err?.code === 'UNAUTHORIZED' ||
	err?.code === 'REVOKED_KEY';
export function plainComputerError(
	err?: { code?: ComputerModeErrorCode; status?: number } | null
): string {
	if (err?.status === 401) return 'Sign in to view computers.';
	if (err?.status === 403) return 'Only the workspace owner can view computers.';
	return (err?.code && ERROR_TEXT[err.code]) || 'Could not load computers right now.';
}
function listErrorCode(status: number, error: unknown): ComputerModeErrorCode {
	if (status === 401 || status === 403) return 'UNAUTHORIZED';
	if (error && typeof error === 'object' && 'code' in error && error.code === 'COMPUTER_OFFLINE')
		return 'COMPUTER_OFFLINE';
	return 'UNAUTHORIZED';
}

function toListResult(ok: boolean, status: number, body: unknown): ComputersListResult {
	const rec = (body && typeof body === 'object' ? body : {}) as {
		ok?: boolean;
		computers?: ComputerProjectionRow[];
		code?: ComputerModeErrorCode;
		error?: unknown;
	};
	if (!ok || !rec.ok || !Array.isArray(rec.computers))
		return {
			ok: false,
			computers: [],
			counts: countByStatus([]),
			error: {
				code: rec.code ?? listErrorCode(status, rec.error),
				message: typeof rec.error === 'string' ? rec.error : 'Could not load computers.',
				status
			}
		};
	const computers = assembleComputerCards(rec.computers);
	return { ok: true, computers, counts: countByStatus(computers) };
}
export async function fetchComputers(
	options: ComputersClientOptions = {},
	project?: string
): Promise<ComputersListResult> {
	const root = (options.baseUrl ?? '').replace(/\/$/, '');
	const q = project?.trim() ? `?project=${encodeURIComponent(project.trim())}` : '';
	try {
		const res = await (options.fetcher ?? fetch)(`${root}/api/computers${q}`, {
			headers: { accept: 'application/json' }
		});
		return toListResult(res.ok, res.status, await res.json().catch(() => null));
	} catch {
		return {
			ok: false,
			computers: [],
			counts: countByStatus([]),
			error: { code: 'COMPUTER_OFFLINE', message: 'Could not reach the Hub server.', status: 0 }
		};
	}
}

export async function sendComputerModeIntent(
	intent: ComputerModeIntent,
	options: ComputersClientOptions = {}
): Promise<ComputerModeDecision> {
	const root = (options.baseUrl ?? '').replace(/\/$/, '');
	const { computerId, ...body } = intent;
	try {
		const res = await (options.fetcher ?? fetch)(
			`${root}/api/computers/${encodeURIComponent(computerId)}/mode`,
			{
				method: 'POST',
				headers: { 'content-type': 'application/json', accept: 'application/json' },
				body: JSON.stringify(body)
			}
		);
		const data = await res.json().catch(() => null);
		return res.ok ? (data as ComputerModeDecision) : readErrorPayload(data, res.status);
	} catch {
		return {
			ok: false,
			status: 0,
			code: 'PAUSE_NOT_DELIVERED',
			error: 'Mode change did not reach the computer. Showing its last confirmed state.'
		};
	}
}
