import { checkAccess } from '@dafuga01/factory-runtime/modules/checkAccess';
import { respond } from '@dafuga01/factory-runtime/modules/respond';
import { env } from '$env/dynamic/private';
import type { z } from 'zod';
import { hubEnvConfig } from '../../configs/development-tooling/hubEnvConfig';
import { hubHttpFailure } from '../../routes/api/[...path]/hub-api-controller/hubHttp';
import { readOverviewText } from '../../routes/api/tracker-overview/trackerOverviewBody';
import { overviewSessions } from '../../routes/api/tracker-overview/trackerOverviewPolicy';
import {
	computerErrorPayloadSchema,
	computerLabelSchema,
	computerListPayloadSchema,
	computerModeBodySchema,
	computerModeSuccessSchema,
	computersGateway,
	signedComputersFetch
} from './ComputersServerFactory.gateway';
import type { ComputersServerDeps } from './ComputersServerFactory.types';
import type { HubApiFactoryEvent } from './hubApiFactoryDispatch.types';

const access = checkAccess({
	who: 'owner',
	allow: [{ kind: 'browser' }, { kind: 'native', resource: 'projects' }]
});
const REFUSALS = {
	'not-configured': [404, 'Not found'],
	'no-session': [401, 'Authentication required'],
	'not-owner': [403, 'Owner access required'],
	'wrong-scope': [403, 'Project scope required']
} as const;
const { json } = respond({ refusals: {} });
const MAX_MODE_BODY_BYTES = 16 * 1024;
const FORWARD_ERROR_STATUSES = new Set([400, 401, 403, 404, 405, 409]);

export { computersGateway };

/** Owner-scoped GET /api/computers proxy returning the validated projection from Tracker hub. */
export async function serveComputers(
	request: Request,
	deps: ComputersServerDeps
): Promise<Response> {
	const url = new URL(request.url);
	if (url.pathname !== '/api/computers') return fail(404, 'UNAUTHORIZED', 'Not found');
	if (request.method !== 'GET') return fail(405, 'INVALID_REQUEST', 'GET required');
	const auth = await checkOwnerAccess(request, deps);
	if (auth) return auth;
	const project = readProjectQuery(url.searchParams);
	if (project === false) return fail(400, 'INVALID_REQUEST', 'Invalid project query parameter');
	if (!deps.gateway) return fail(503, 'COMPUTER_OFFLINE', 'Computers gateway is not configured.');
	const path = project ? `/api/computers?project=${encodeURIComponent(project)}` : '/api/computers';
	return forwardList(path, deps);
}

/** Owner-scoped POST /api/computers/:id/mode proxy forwarding validated intents to Tracker hub. */
export async function serveComputerMode(
	request: Request,
	computerId: string,
	deps: ComputersServerDeps
): Promise<Response> {
	const url = new URL(request.url);
	if (request.method !== 'POST') return fail(405, 'INVALID_REQUEST', 'POST required');
	const auth = await checkOwnerAccess(request, deps);
	if (auth) return auth;
	const cleanId = readComputerId(computerId);
	if (!cleanId || url.search) return fail(400, 'INVALID_REQUEST', 'Invalid computer mode target');
	const parsed = await readModeBody(request);
	if (parsed instanceof Response) return parsed;
	if (!deps.gateway)
		return fail(503, 'PAUSE_NOT_DELIVERED', 'Computers gateway is not configured.');
	const path = `/api/computers/${encodeURIComponent(cleanId)}/mode`;
	return forwardMode(path, cleanId, parsed, deps);
}

/** SvelteKit route handler for GET /api/computers. */
export function handleComputers({ request, platform }: HubApiFactoryEvent): Promise<Response> {
	return serveComputers(request, buildDeps(platform));
}

/** SvelteKit route handler for POST /api/computers/[id]/mode. */
export function handleComputerMode({
	request,
	platform,
	params
}: HubApiFactoryEvent): Promise<Response> {
	return serveComputerMode(request, params?.id ?? '', buildDeps(platform));
}

function buildDeps(platform: App.Platform | undefined): ComputersServerDeps {
	const privateEnv: Record<string, unknown> = { ...env, ...platform?.env };
	const config = hubEnvConfig(privateEnv);
	return {
		ownerId: config.HARNESS_TRACKER_OVERVIEW_OWNER_ACTOR_ID,
		sessions: overviewSessions(config),
		gateway: computersGateway(privateEnv.HARNESS_TRACKER_COMPUTERS_GATEWAY),
		now: Date.now(),
		fetcher: fetch
	};
}

async function checkOwnerAccess(
	request: Request,
	deps: ComputersServerDeps
): Promise<Response | null> {
	const session = deps.ownerId?.trim() ? await deps.sessions?.resolve(request) : null;
	const decision = access(session, deps.ownerId);
	if (decision.allowed) return null;
	const [status, error] = REFUSALS[decision.reason];
	return fail(status, 'UNAUTHORIZED', error);
}

async function readModeBody(
	request: Request
): Promise<z.infer<typeof computerModeBodySchema> | Response> {
	const media = request.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase();
	if (media !== 'application/json') return fail(415, 'INVALID_REQUEST', 'JSON body required');
	let text: string;
	try {
		text = await readOverviewText(request, MAX_MODE_BODY_BYTES);
	} catch (cause) {
		const res = hubHttpFailure(cause);
		res.headers.set('Cache-Control', 'private, no-store');
		return res;
	}
	try {
		const parsed = computerModeBodySchema.safeParse(JSON.parse(text));
		if (!parsed.success) return fail(400, 'INVALID_REQUEST', 'Invalid mode request payload');
		return parsed.data;
	} catch {
		return fail(400, 'INVALID_REQUEST', 'Invalid JSON body');
	}
}

async function forwardList(path: string, deps: ComputersServerDeps): Promise<Response> {
	try {
		const upstream = await signedComputersFetch('GET', path, '', deps);
		if (upstream.status !== 200) return await forwardError(upstream, 'COMPUTER_OFFLINE');
		const data = computerListPayloadSchema.safeParse(await upstream.json());
		if (!data.success) return fail(503, 'COMPUTER_OFFLINE', 'Computers state is unavailable.');
		return json(data.data);
	} catch {
		return fail(503, 'COMPUTER_OFFLINE', 'Could not reach the Tracker hub.');
	}
}

async function forwardMode(
	path: string,
	computerId: string,
	body: z.infer<typeof computerModeBodySchema>,
	deps: ComputersServerDeps
): Promise<Response> {
	try {
		const upstream = await signedComputersFetch('POST', path, JSON.stringify(body), deps);
		if (upstream.status !== 200) return await forwardError(upstream, 'PAUSE_NOT_DELIVERED');
		const data = computerModeSuccessSchema.safeParse(await upstream.json());
		if (
			!data.success ||
			data.data.computerId !== computerId ||
			data.data.project !== body.project ||
			data.data.requestId !== body.requestId
		) {
			return fail(503, 'PAUSE_NOT_DELIVERED', 'Mode change could not be confirmed.');
		}
		return json(data.data);
	} catch {
		return fail(503, 'PAUSE_NOT_DELIVERED', 'Mode change could not be confirmed.');
	}
}

async function forwardError(upstream: Response, fallbackCode: string): Promise<Response> {
	if (!FORWARD_ERROR_STATUSES.has(upstream.status)) {
		await upstream.body?.cancel();
		return fail(503, fallbackCode, 'Tracker hub request could not be completed.');
	}
	const parsed = computerErrorPayloadSchema.safeParse(await upstream.json().catch(() => null));
	if (!parsed.success) return fail(upstream.status, fallbackCode, 'Request was rejected.');
	return json(parsed.data, upstream.status);
}

function readProjectQuery(params: URLSearchParams): string | undefined | false {
	const keys = [...params.keys()];
	if (keys.length === 0) return undefined;
	if (keys.some((key) => key !== 'project') || params.getAll('project').length !== 1) return false;
	const parsed = computerLabelSchema.safeParse(params.get('project'));
	return parsed.success ? parsed.data : false;
}

function readComputerId(raw: string): string | null {
	const trimmed = raw.trim();
	return trimmed && trimmed.length <= 180 && !trimmed.includes('/') ? trimmed : null;
}

function fail(status: number, code: string, error: string): Response {
	return json({ ok: false, code, error }, status);
}
