// @harness-uid u_kw7hf3onif
import { readFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { operationPlans } from './domainFactoryInputs';
import type { OperationSpec } from './operationDataSource';

function relativeImport(fromFile: string, target: string): string {
	const path = relative(dirname(fromFile), target).split(sep).join('/');
	return path.startsWith('.') ? path : `./${path}`;
}

export function operationModulePath(root: string, spec: OperationSpec): string {
	return join(root, 'output/built-factories', spec.factory, 'steps', spec.step, `${spec.step}.ts`);
}

export function operationHandlerPath(spec: OperationSpec): string {
	return `packages/hub/src/routes/api/${spec.apiPath}/handle${spec.factory}.ts`;
}

export function operationRoutePath(spec: OperationSpec): string {
	return `packages/hub/src/routes/api/${spec.apiPath}/+server.ts`;
}

export function operationEndpointSource(spec: OperationSpec): string {
	const handler = `handle${spec.factory}`;
	return `import { ${handler} } from './${handler}';
import type { RequestHandler } from './$types';
export const GET: RequestHandler = ({ request, platform }) => ${handler}(request, platform?.env);`;
}

export function verifyOperationPlanContract(spec: OperationSpec): string | undefined {
	const plan = operationPlans(spec.domain).find((entry) => entry.factory === spec.factory);
	const step = plan?.steps[0];
	if (!step) return `Missing dedicated operation plan for ${spec.factory}`;
	if (step.id !== spec.step) return `${spec.factory} step mismatch: expected ${spec.step}`;
	if (step.apiRequest !== `GET /api/${spec.apiPath}`)
		return `${spec.factory} route mismatch: expected GET /api/${spec.apiPath}`;
	const inputs = spec.factory === 'ReadScheduled' ? 'cursor?,limit?,source?' : 'cursor?,limit?';
	if (step.inputs.join(',') !== inputs)
		return `${spec.factory} inputs mismatch: expected ${inputs}`;
	if (step.outputs.join(',') !== `${spec.outputKey},nextCursor`)
		return `${spec.factory} outputs mismatch: expected ${spec.outputKey},nextCursor`;
	if (step.proposal?.storage !== `D1 ${spec.table} (proposed)`)
		return `${spec.factory} storage mismatch: expected D1 ${spec.table} (proposed)`;
	return undefined;
}

export function verifyOperationStep(root: string, spec: OperationSpec): string | undefined {
	const planIssue = verifyOperationPlanContract(spec);
	if (planIssue) return planIssue;
	const source = readFileSync(operationModulePath(root, spec), 'utf8');
	if (!new RegExp(`export\\s+async\\s+function\\s+execute${spec.factory}\\s*\\(`).test(source))
		return `${spec.factory}.${spec.step} has no expected execute${spec.factory} entrypoint`;
	if (/\b(?:snapshot|hub-home|tracker-overview|hub-personal)\b/i.test(source))
		return `${spec.factory}.${spec.step} must not read snapshot routes or payloads`;
	if (!new RegExp(`operation\\s*:\\s*['"]${spec.factory}['"]`).test(source))
		return `${spec.factory}.${spec.step} must invoke d1 read for operation ${spec.factory}`;
	if (!new RegExp(`\\b${spec.outputKey}\\b`).test(source))
		return `${spec.factory}.${spec.step} must return exact output key ${spec.outputKey}`;
	return undefined;
}

function operationHandlerBody(spec: OperationSpec): string {
	const key = spec.outputKey;
	const scheduled = spec.factory === 'ReadScheduled';
	const sourceType = scheduled ? "source?: 'all' | 'tracker' | 'claude';" : '';
	const sourceCheck = scheduled ? `const source = url.searchParams.get('source');
	if (source !== null) {
		if (source !== 'tracker' && source !== 'claude' && source !== 'all') return null;
		input.source = source;
	}` : '';
	return `export type ${spec.factory}PlatformEnv = App.Platform['env'];
const json = (value: unknown, status = 200) => Response.json(value, { status, headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' } });

function parseQuery(url: URL): { cursor?: string; limit?: number; ${sourceType} } | null {
	for (const name of url.searchParams.keys()) {
		if (name !== 'cursor' && name !== 'limit'${scheduled ? " && name !== 'source'" : ''}) return null;
	}
	const input: { cursor?: string; limit?: number; ${sourceType} } = {};
	${sourceCheck}
	if (url.searchParams.has('cursor')) {
		const cursor = url.searchParams.get('cursor')?.trim() ?? '';
		if (!cursor || cursor.length > 200) return null;
		input.cursor = cursor;
	}
	if (url.searchParams.has('limit')) {
		const limit = Number(url.searchParams.get('limit'));
		if (!Number.isInteger(limit) || limit < 1 || limit > 100) return null;
		input.limit = limit;
	}
	return input;
}

function validateOutput(value: unknown): Record<string, unknown> | null {
	if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
	const record = value as Record<string, unknown>;
	const items = record['${key}'];
	const next = record.nextCursor ?? null;
	if (!Array.isArray(items) || (next !== null && typeof next !== 'string')) return null;
	return { ${key}: items, nextCursor: next };
}

function operationFailure(error: unknown): Response {
	const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
	if (code === 'INVALID_REQUEST' || code === 'MALFORMED_REQUEST' || code === 'invalid-input' || code === 'invalid-request') return json({ error: 'invalid-input' }, 400);
	if (code === 'UNAUTHENTICATED') return json({ error: 'session-required' }, 401);
	if (code === 'UNAUTHORIZED') return json({ error: 'forbidden' }, 403);
	if (code === 'NOT_FOUND') return json({ error: 'not-found' }, 404);
	const response = hubHttpFailure(error);
	response.headers.set('Cache-Control', 'private, no-store');
	return response;
}`;
}

function operationHandlerExport(spec: OperationSpec): string {
	const fn = `execute${spec.factory}`;
	return `export async function handle${spec.factory}(request: Request, platformEnv?: ${spec.factory}PlatformEnv): Promise<Response> {
	if (request.method !== 'GET') return json({ error: 'method-not-allowed' }, 405);
	const config = hubEnvConfig({ ...env, ...platformEnv });
	try {
		const limited = await hubRateLimit({ request, db: config.DB, secret: config.HARNESS_SESSION_SECRET, ip: request.headers.get('CF-Connecting-IP') ?? undefined });
		if (limited) return limited;
		const session = await overviewSessions(config)?.resolve(request);
		if (!session) return json({ error: 'session-required' }, 401);
		if (!config.HARNESS_TRACKER_OVERVIEW_OWNER_ACTOR_ID || session.actor.id !== config.HARNESS_TRACKER_OVERVIEW_OWNER_ACTOR_ID) return json({ error: 'forbidden' }, 403);
		if (!config.DB) return json({ error: 'unavailable' }, 503);
		const query = parseQuery(new URL(request.url));
		if (!query) return json({ error: 'invalid-input' }, 400);
		const db = config.DB;
		const ownerId = session.actor.id;
		const d1 = async (action: string, req: Record<string, unknown>): Promise<Record<string, unknown>> => {
			if (action !== 'read' || req.operation !== '${spec.factory}') throw Object.assign(new Error('Unsupported operation'), { code: 'invalid-input' });
			return (await Data.${spec.dataExport}(db, ownerId, { ${spec.factory === 'ReadScheduled' ? 'source: query.source,' : ''} cursor: typeof req.cursor === 'string' ? req.cursor : undefined, limit: typeof req.limit === 'number' ? req.limit : undefined })) as unknown as Record<string, unknown>;
		};
		const output = validateOutput(await ${fn}(query, { d1 }));
		if (!output) return json({ error: 'invalid-output' }, 502);
		return json(output);
	} catch (error) { return operationFailure(error); }
}`;
}

export function operationHandlerSource(root: string, spec: OperationSpec): string {
	const from = resolve(root, operationHandlerPath(spec));
	const rel = (target: string) => relativeImport(from, resolve(root, target)).replace(/\.ts$/, '');
	const stepImport = relativeImport(from, operationModulePath(root, spec)).replace(/\.ts$/, '');
	return `import { execute${spec.factory} } from '${stepImport}';
import * as Data from '${rel(spec.dataPath)}';
import { env } from '$env/dynamic/private';
import { hubEnvConfig } from '${rel('packages/hub/src/configs/development-tooling/hubEnvConfig')}';
import { overviewSessions } from '${rel('packages/hub/src/routes/api/tracker-overview/trackerOverviewPolicy')}';
import { hubHttpFailure } from '${rel('packages/hub/src/routes/api/[...path]/hub-api-controller/hubHttp')}';
import { hubRateLimit } from '${rel('packages/hub/src/routes/api/[...path]/hubRateLimit')}';

${operationHandlerBody(spec)}

${operationHandlerExport(spec)}`;
}
