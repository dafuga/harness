import type {
	ComputerModeAction,
	ComputerModeCaller,
	ComputerModeErrorCode,
	ComputerModeHttpRequest,
	ComputerModeRequest,
	ComputerModeStoreDeps
} from './computerMode.types';
import { applyComputerModeChange, projectComputers } from './computerModeStore';

const MODE_PATH = /^\/api\/computers\/([^/]+)\/mode$/;
const ALLOWED_BODY_KEYS = new Set(['mode', 'project', 'revision', 'requestId']);
const MAX_LABEL_LEN = 180;

/**
 * Pure server route adapter for GET /api/computers and POST /api/computers/:id/mode.
 * Returns null for non-matching paths so existing routers cleanly fall through.
 */
export function routeComputerMode(
	deps: ComputerModeStoreDeps,
	req: ComputerModeHttpRequest
): Response | null {
	const isList = req.path === '/api/computers';
	const match = MODE_PATH.exec(req.path);
	if (!isList && !match) return null;

	const authError = checkCallerAuth(deps, req.caller);
	if (authError) return authError;
	const caller = req.caller!;
	const now = (deps.now ?? Date.now)();

	if (isList) {
		if (req.method !== 'GET') return errorReply(405, 'INVALID_REQUEST', 'GET required');
		return handleList(deps, caller, req.query, now);
	}
	if (req.method !== 'POST') return errorReply(405, 'INVALID_REQUEST', 'POST required');
	const computerId = decodeComputerId(match![1]);
	if (!computerId) return errorReply(400, 'INVALID_REQUEST', 'Invalid computer id');
	return handleModeChange(deps, caller, { computerId, rawBody: req.body ?? '', now });
}

function handleList(
	deps: ComputerModeStoreDeps,
	caller: ComputerModeCaller,
	query: URLSearchParams | undefined,
	now: number
): Response {
	const requestedProject = query?.get('project')?.trim() || undefined;
	if (!hasListScope(caller, requestedProject)) {
		return errorReply(403, 'UNAUTHORIZED', 'Scoped project and host access is not authorized');
	}
	let rows = projectComputers(deps.storage.sql, {
		now,
		project: requestedProject,
		offlineThresholdMs: deps.offlineThresholdMs
	});
	if (caller.projects) {
		const allowed = new Set(caller.projects);
		rows = rows.filter((row) => row.project !== null && allowed.has(row.project));
	}
	if (caller.hosts) {
		const allowedHosts = new Set(caller.hosts);
		rows = rows.filter((row) => allowedHosts.has(row.id));
	}
	return jsonReply(200, { ok: true, computers: rows });
}

function hasListScope(caller: ComputerModeCaller, requestedProject: string | undefined): boolean {
	if (caller.verified !== 'admin' && (!caller.projects || !caller.hosts)) return false;
	return !requestedProject || isProjectAllowed(caller, requestedProject);
}

function handleModeChange(
	deps: ComputerModeStoreDeps,
	caller: ComputerModeCaller,
	input: { computerId: string; rawBody: string; now: number }
): Response {
	const parsed = parseModeRequest(input.computerId, input.rawBody);
	if (!parsed.ok) return errorReply(400, 'INVALID_REQUEST', parsed.error);
	const request = parsed.value;
	if (!isScopeAllowed(caller, request.project, request.computerId)) {
		return errorReply(403, 'UNAUTHORIZED', 'Scoped project and host access is not authorized');
	}
	const actor = caller.actor?.trim() || `${caller.verified}:${caller.key.slice(0, 12)}`;
	const decision = applyComputerModeChange(deps.storage, request, { actor, now: input.now });
	if (!decision.ok) {
		return jsonReply(decision.status, {
			ok: false,
			code: decision.code,
			error: decision.error,
			...(decision.mode !== undefined ? { mode: decision.mode } : {}),
			...(decision.revision !== undefined ? { revision: decision.revision } : {})
		});
	}
	return jsonReply(200, decision);
}

function checkCallerAuth(
	deps: ComputerModeStoreDeps,
	caller: ComputerModeCaller | undefined
): Response | null {
	if (!caller || !caller.key) {
		return errorReply(401, 'UNAUTHORIZED', 'Authentication required');
	}
	if (deps.isRevoked(caller.key)) {
		return errorReply(401, 'REVOKED_KEY', 'Key has been cancelled');
	}
	if (caller.verified === 'shared') {
		return errorReply(401, 'UNAUTHORIZED', 'Shared caller cannot access computer mode controls');
	}
	return null;
}

function isProjectAllowed(caller: ComputerModeCaller, project: string): boolean {
	if (!caller.projects) return caller.verified === 'admin';
	return caller.projects.includes(project);
}

function isScopeAllowed(caller: ComputerModeCaller, project: string, host: string): boolean {
	if (!isProjectAllowed(caller, project)) return false;
	if (!caller.hosts) return caller.verified === 'admin';
	return caller.hosts.includes(host);
}

function parseModeRequest(
	computerId: string,
	rawBody: string
): { ok: true; value: ComputerModeRequest } | { ok: false; error: string } {
	let parsed: unknown;
	try {
		parsed = JSON.parse(rawBody);
	} catch {
		return { ok: false, error: 'Invalid JSON body' };
	}
	if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
		return { ok: false, error: 'Expected JSON object' };
	}
	return readModeFields(computerId, parsed as Record<string, unknown>);
}

function readModeFields(
	computerId: string,
	record: Record<string, unknown>
): { ok: true; value: ComputerModeRequest } | { ok: false; error: string } {
	const unexpected = Object.keys(record).find((key) => !ALLOWED_BODY_KEYS.has(key));
	if (unexpected) return { ok: false, error: `Unexpected field: ${unexpected}` };
	if (!isModeAction(record.mode))
		return { ok: false, error: 'mode must be pause, drain, or resume' };
	const project = readLabel(record.project);
	const requestId = readLabel(record.requestId);
	if (!project || !requestId) return { ok: false, error: 'project and requestId are required' };
	if (!isNonNegInt(record.revision)) {
		return { ok: false, error: 'revision must be a non-negative integer' };
	}
	return {
		ok: true,
		value: { computerId, project, mode: record.mode, revision: record.revision, requestId }
	};
}

function isNonNegInt(value: unknown): value is number {
	return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function decodeComputerId(segment: string): string | null {
	try {
		const decoded = decodeURIComponent(segment).trim();
		if (!decoded || decoded.length > MAX_LABEL_LEN || decoded.includes('/')) return null;
		return decoded;
	} catch {
		return null;
	}
}

function isModeAction(value: unknown): value is ComputerModeAction {
	return value === 'pause' || value === 'drain' || value === 'resume';
}

function readLabel(value: unknown): string | null {
	return typeof value === 'string' && value.trim().length > 0 && value.length <= MAX_LABEL_LEN
		? value.trim()
		: null;
}

function errorReply(status: number, code: ComputerModeErrorCode, error: string): Response {
	return jsonReply(status, { ok: false, code, error });
}

function jsonReply(status: number, payload: unknown): Response {
	return new Response(JSON.stringify(payload), {
		status,
		headers: {
			'content-type': 'application/json; charset=utf-8',
			'cache-control': 'no-store'
		}
	});
}
