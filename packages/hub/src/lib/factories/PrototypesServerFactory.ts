import { servePrototypeImports } from './PrototypesServerFactory.imports';
import { hostedCapabilities } from '../../../../desktop/src/utils/networking-security/hostedCapabilities';
import type { Actor } from 'collaboration';
import type { z } from 'zod';
import { HubAgentController } from '../../routes/api/[...path]/hub-api-controller/HubAgentController';
import { hubHttpFailure } from '../../routes/api/[...path]/hub-api-controller/hubHttp';
import { hubFail, hubHash } from '../../utils/development-tooling/hubJson';
import { hubHttp, hubBody } from '../../utils/networking-security/hub-http/hubHttp';
import type { HubApiRuntime } from '../../utils/networking-security/hubRuntime';
import { PrototypesFactory as App } from './PrototypesFactory';

type Context = ReturnType<HubApiRuntime['connect']> & {
	actor: Actor;
	part: string;
	scope: z.infer<typeof App.scope>;
};
type Change = z.infer<typeof App.action>;

async function affected({ actor, part, projection, scope: { projectId, commit } }: Context) {
	const registry = await projection.registry(actor, projectId, commit);
	const unit = registry.units.find((u) => u.id === part);
	if (
		registry.commit !== commit ||
		!unit ||
		unit.status !== 'active' ||
		!['component', 'page', 'layout', 'shell'].includes(unit.kind)
	)
		return hubFail('revision-mismatch');
	return App.consumers(part, registry.units);
}

async function read(c: Context) {
	const { actor, part, scope, projection, api } = c;
	const { projectId, branch, commit, version } = scope;
	const query = { entityId: part, branch, commit };
	const detail = await projection.entity(actor, projectId, query);
	const design = detail.versions.find((d) => d.version === version);
	if (!design) return hubFail('revision-mismatch');
	const consumers = await affected(c);
	const canComment = hostedCapabilities(await api.getProject(actor, projectId), projectId).comments;
	const threads = App.threads(
		await api.listThreads(actor, { projectId, entityId: part, commit }),
		part,
		scope,
		design.images
	);
	const { revision } = await projection.snapshot(actor, projectId, { branch, commit });
	const current =
		revision.atTip &&
		revision.branch === branch &&
		revision.commit === commit &&
		revision.tip === commit &&
		detail.versions.at(-1)?.version === version;
	const preview = await hubHash(
		JSON.stringify([
			actor.id,
			part,
			projectId,
			branch,
			commit,
			version,
			design.approval,
			design.images,
			consumers,
			threads
		])
	);
	return { part, ...scope, design, consumers, threads, current, canComment, preview };
}

function commentTarget(
	view: Awaited<ReturnType<typeof read>>,
	action: Extract<Change, { action: 'comment' }>
) {
	const original = view.threads.find((t) => t.id === action.threadId);
	if (original && action.target) return hubFail('anchor-conflict');
	const target = original?.target ?? action.target ?? null;
	if (target && !App.published(view.design.images, target)) return hubFail('revision-mismatch');
	return target;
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
	return hubHttp(
		{ thread, requestId: action.requestId, collaborationCommit: result.collaborationCommit },
		201
	);
}

function agentBody(
	view: Awaited<ReturnType<typeof read>>,
	action: Extract<Change, { action: 'apply' }>
) {
	const { design, part, consumers, threads, branch, commit, version } = view;
	const approval = design.approval;
	if (!approval?.current || approval.version !== version) return hubFail('conflict');
	const thread = threads.find((t) => t.id === action.threadId);
	if (!thread?.messages.length) return hubFail('conflict');
	if (thread.target && !approval.imageHashes.includes(thread.target.imageSha256))
		return hubFail('conflict');
	const { requestId, provider, model, threadId } = action;
	const text = JSON.stringify({
		part,
		version,
		consumers,
		target: thread.target,
		feedback: thread.messages.map((m) => m.text)
	});
	const input = {
		mode: 'change',
		provider,
		model,
		effort: null,
		entityId: part,
		threadId,
		text,
		approval: {
			version,
			imageHashes: approval.imageHashes,
			contractHash: approval.contractHash,
			option: approval.option
		}
	};
	return JSON.stringify({ method: 'startRun', requestId, revision: { branch, commit }, input });
}

export class PrototypesServerFactory {
	static readonly imports = servePrototypeImports;
	constructor(private readonly runtime: HubApiRuntime) {}
	async serve(request: Request, plan?: string) {
		try {
			const actor = await this.runtime.auth.actor(request);
			if (!actor) return hubHttp({ error: 'session-required' }, 401);
			if (!['GET', 'POST'].includes(request.method))
				return hubHttp({ error: 'method-denied' }, 405);
			const url = new URL(request.url);
			const part = App.part.safeParse(plan).data;
			if (!part) return hubFail('invalid-input');
			if (request.method === 'GET') {
				const scope = App.scope.safeParse(Object.fromEntries(url.searchParams)).data;
				if (!scope) return hubFail('invalid-input');
				return hubHttp(await read({ ...this.runtime.connect(), part, actor, scope }));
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
		const result = await new HubAgentController({
			...c,
			projectId: c.scope.projectId,
			executor: this.runtime.agent,
			request
		}).handle();
		return launchReceipt(result, view);
	}
}

async function launchReceipt(result: Response, view: Awaited<ReturnType<typeof read>>) {
	if (!result.ok) return result;
	const receipt = (await result.json()) as { runId?: unknown };
	if (typeof receipt?.runId !== 'string' || !receipt.runId.trim()) return hubFail('unavailable');
	return hubHttp({ runId: receipt.runId, version: view.version, part: view.part }, 202);
}
