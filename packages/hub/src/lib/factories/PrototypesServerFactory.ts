import { checkAccess } from '@dafuga01/factory-runtime/modules/checkAccess';
import { confirmReceipt } from '@dafuga01/factory-runtime/modules/confirmReceipt';
import { respond } from '@dafuga01/factory-runtime/modules/respond';
import { sendCommand } from '@dafuga01/factory-runtime/modules/sendCommand';
import { servePrototypeImports } from './PrototypesServerFactory.imports';
import {
	agentBody,
	commentTarget,
	read,
	type Change,
	type Context
} from './PrototypesServerFactory.versions';
import { HubAgentController } from '../../routes/api/[...path]/hub-api-controller/HubAgentController';
import { hubHttpFailure } from '../../routes/api/[...path]/hub-api-controller/hubHttp';
import { hubFail } from '../../utils/development-tooling/hubJson';
import { hubBody } from '../../utils/networking-security/hub-http/hubHttp';
import type { HubApiRuntime } from '../../utils/networking-security/hubRuntime';
import { PrototypesFactory as App } from './PrototypesFactory';

// The session's kind is not read here: either kind may act, so long as the actor has an id.
const access = checkAccess({ who: 'signed-in', allow: [{ kind: 'browser' }, { kind: 'native' }] });
const wake = sendCommand({ rejected: [400, 403, 404, 409], accepted: [200, 202] });
const started = confirmReceipt({ outcomes: ['started'] });
const { json } = respond({ refusals: {} });

function reply(body: unknown, status = 200): Response {
	const response = json(body, status);
	response.headers.set('Referrer-Policy', 'no-referrer');
	return response;
}

async function comment(
	c: Context,
	view: Awaited<ReturnType<typeof read>>,
	action: Extract<Change, { action: 'comment' }>
) {
	const {
		actor,
		api,
		part,
		scope: { projectId, branch, commit, version }
	} = c;
	const target = commentTarget(view, action);
	const anchor = {
		branch,
		commit,
		entityId: part,
		version,
		...(target ?? { imageSha256: null, state: null, viewport: null, region: null })
	};
	const result = await api.addComment(actor, {
		projectId,
		anchor,
		requestId: action.requestId,
		threadId: action.threadId,
		text: action.text
	});
	const [thread] = App.threads([result], part, c.scope, view.design.images);
	if (
		!thread ||
		JSON.stringify(thread.target) !== JSON.stringify(target) ||
		(action.threadId && thread.id !== action.threadId) ||
		!result.comments.some(
			(m) => m.requestId === action.requestId && m.actor.id === actor.id && m.text === action.text
		)
	)
		return hubFail('unavailable');
	return reply(
		{ thread, requestId: action.requestId, collaborationCommit: result.collaborationCommit },
		201
	);
}

export class PrototypesServerFactory {
	static readonly imports = servePrototypeImports;
	constructor(private readonly runtime: HubApiRuntime) {}
	async serve(request: Request, plan?: string) {
		try {
			const actor = await this.runtime.auth.actor(request);
			if (!actor || !access({ actor, kind: 'browser' }).allowed)
				return reply({ error: 'session-required' }, 401);
			if (!['GET', 'POST'].includes(request.method)) return reply({ error: 'method-denied' }, 405);
			const url = new URL(request.url);
			const part = App.part.safeParse(plan).data;
			if (!part) return hubFail('invalid-input');
			if (request.method === 'GET') {
				const scope = App.scope.safeParse(Object.fromEntries(url.searchParams)).data;
				if (!scope) return hubFail('invalid-input');
				return reply(await read({ ...this.runtime.connect(), part, actor, scope }));
			}
			if (request.headers.get('origin') !== url.origin) return hubFail('origin-denied');
			const action = App.action.safeParse(await hubBody(request)).data;
			if (!action) return hubFail('invalid-input');
			const scope = App.scope.strip().parse(action);
			return await this.write({ ...this.runtime.connect(), part, actor, scope }, action, url);
		} catch (error) {
			return hubHttpFailure(error);
		}
	}

	private async write(c: Context, action: Change, url: URL) {
		const view = await read(c);
		if (!view.current || view.preview !== action.preview) return hubFail('revision-mismatch');
		if (action.threadId && !view.threads.some((t) => t.id === action.threadId))
			return hubFail('anchor-conflict');
		if (action.action === 'comment') return comment(c, view, action);
		const body = agentBody(view, action);
		if (new TextEncoder().encode(body).length > 20000) return hubFail('invalid-input');
		const request = new Request(url, {
			method: 'POST',
			headers: { origin: url.origin, 'content-type': 'application/json' },
			body
		});
		const agent = new HubAgentController({
			...c,
			projectId: c.scope.projectId,
			executor: this.runtime.agent,
			request
		});
		return wakeAgent(() => agent.handle(), view);
	}
}

/**
 * Sends the start once. A refusal or an unclear answer goes back as the agent gave it; a run is
 * reported as started only with its run id.
 */
async function wakeAgent(send: () => Promise<Response>, view: Awaited<ReturnType<typeof read>>) {
	let answer: Response | undefined;
	let failure: unknown;
	const sent = await wake(async () => {
		try {
			const given = await send();
			// Two responses over one read body: send-command may cancel the one it is handed.
			const body = await given.text();
			answer = new Response(body, given);
			return new Response(body, given);
		} catch (error) {
			failure = error;
			throw error;
		}
	});
	if (!answer) throw failure;
	if (sent.kind !== 'reply') return answer.ok ? hubFail('unavailable') : answer;
	const proof = started(sent.data, {
		parse: (value) => (value ?? undefined) as { runId?: unknown } | undefined,
		match: ({ runId }) => (typeof runId === 'string' && runId.trim() ? 'started' : undefined)
	});
	if (!proof.confirmed) return hubFail('unavailable');
	return reply({ runId: proof.receipt.runId, version: view.version, part: view.part }, 202);
}
