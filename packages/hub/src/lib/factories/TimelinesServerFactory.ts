import { checkAccess } from '@dafuga01/factory-runtime/modules/checkAccess';
import { checkCanOpenProject } from '@dafuga01/factory-runtime/modules/checkCanOpenProject';
import { respond } from '@dafuga01/factory-runtime/modules/respond';
import { env } from '$env/dynamic/private';
import { z } from 'zod';
import {
	timelineVersion,
	timelineScenes,
	timelinePosition,
	changedScenes
} from '$reports/lib/projects-sessions/hub-home/TimelinesFactory';
import { hubEnvConfig } from '../../configs/development-tooling/hubEnvConfig';
import { hubRuntime } from '../../routes/api/[...path]/hubRuntime';
import { hubHttpFailure } from '../../routes/api/[...path]/hub-api-controller/hubHttp';
import { hubRead, type HubSourceContext } from '../../utils/development-tooling/hubSource';
import { hubJson, hubFail, hubHash } from '../../utils/development-tooling/hubJson';
import type { HubApiRuntime } from '../../utils/networking-security/hubRuntime';
import type { HubApiFactoryEvent } from './hubApiFactoryDispatch.types';

const scope = z.strictObject({ projectId: z.uuid(), commit: z.string().regex(/^[a-f0-9]{40}$/) });
const play = scope.extend({
	conversation: z.string().min(1).max(90),
	options: z
		.string()
		.regex(/^option[0-3]$/)
		.optional(),
	time: z
		.string()
		.regex(/^\d{1,4}(?:\.\d{1,3})?$/)
		.default('0')
});

// The session's kind is not read here: either kind may act, so long as the actor has an id.
const access = checkAccess({ who: 'signed-in', allow: [{ kind: 'browser' }, { kind: 'native' }] });
const { json } = respond({ refusals: {} });
const signedIn = <A extends { id: string }>(actor: A | null): actor is A =>
	!!actor && access({ actor, kind: 'browser' }).allowed;

function reply(body: unknown, status = 200): Response {
	const response = json(body, status);
	response.headers.set('Referrer-Policy', 'no-referrer');
	return response;
}

async function read(context: HubSourceContext, version: string) {
	const path = 'output/prototypes/' + version + '/prototype.json';
	const bytes = await hubRead(context, path);
	if (bytes.byteLength > 2_000_000) return hubFail();
	const raw = hubJson(bytes);
	if (!raw || typeof raw !== 'object' || !('revision' in raw)) return hubFail();
	const { revision, ...data } = raw;
	if (revision !== version || (await hubHash(JSON.stringify(data))) !== version)
		return hubFail('revision-mismatch');
	const parsed = z
		.object({ version: z.literal(1), parent: timelineVersion.nullable(), design: z.unknown() })
		.safeParse(data);
	if (!parsed.success) return hubFail();
	try {
		return {
			kind: 'temporal-design',
			playerVersion: '1.0.0',
			revision,
			parent: parsed.data.parent,
			conversations: timelineScenes(parsed.data.design)
		};
	} catch {
		return hubFail();
	}
}

function timelineQuery(request: Request, design?: string) {
	const url = new URL(request.url);
	const version = timelineVersion.safeParse(design).data;
	const base = '/api/timelines/' + version;
	const action = url.pathname.slice(base.length);
	if (!version || !url.pathname.startsWith(base) || !['', '/play', '/compare'].includes(action))
		return hubFail('invalid-input');
	const values = Object.fromEntries(url.searchParams);
	if (url.searchParams.size !== Object.keys(values).length) return hubFail('invalid-input');
	const query = (action === '/play' ? play : scope).safeParse(values).data;
	if (!query) return hubFail('invalid-input');
	return { query, action, version, values };
}
function playScene(current: Awaited<ReturnType<typeof read>>, values: Record<string, string>) {
	const version = current.revision;
	const { conversation, options, time } = play.parse(values);
	const scene = current.conversations.find((c) => c.id === conversation);
	if (!scene) return hubFail('not-found');
	const position = timelinePosition(scene, options, Number(time));
	if (!position) return hubFail('invalid-input');
	return reply({ revision: version, conversation, ...position });
}
export async function timelines(runtime: HubApiRuntime, request: Request, design?: string) {
	try {
		const actor = await runtime.auth.actor(request);
		if (!signedIn(actor)) return reply({ error: 'session-required' }, 401);
		if (request.method !== 'GET') return reply({ error: 'method-denied' }, 405);
		const { query, action, version, values } = timelineQuery(request, design);
		const { api, projection } = runtime.connect();
		const canOpen = checkCanOpenProject({
			open: (actorId, projectId) => api.getProject({ ...actor, id: actorId }, projectId)
		});
		if (!(await canOpen(actor.id, query.projectId)).allowed) return hubFail('forbidden');
		const context = await projection.load(actor, query.projectId, query.commit);
		const current = await read(context, version);
		if (action === '/compare') {
			const previous = current.parent ? await read(context, current.parent) : null;
			return reply({
				revision: version,
				parent: current.parent,
				...changedScenes(current.conversations, previous?.conversations ?? [])
			});
		}
		if (action === '/play') return playScene(current, values);
		return reply(current);
	} catch (error) {
		return hubHttpFailure(error);
	}
}
export function serveTimelines({ request, platform, params }: HubApiFactoryEvent) {
	return timelines(hubRuntime(hubEnvConfig({ ...env, ...platform?.env })), request, params?.design);
}
