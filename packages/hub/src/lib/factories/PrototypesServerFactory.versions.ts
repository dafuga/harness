import { hostedCapabilities } from '../../../../desktop/src/utils/networking-security/hostedCapabilities';
import type { Actor } from 'collaboration';
import type { z } from 'zod';
import { hubFail, hubHash } from '../../utils/development-tooling/hubJson';
import type { HubApiRuntime } from '../../utils/networking-security/hubRuntime';
import { PrototypesFactory as App } from './PrototypesFactory';

export type Context = ReturnType<HubApiRuntime['connect']> & {
	actor: Actor;
	part: string;
	scope: z.infer<typeof App.scope>;
};
export type Change = z.infer<typeof App.action>;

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

/**
 * check-can-open-or-comment: the project must open for this person before anything is read. The
 * store's own transaction refuses a comment from someone who may not write one.
 */
async function checkCanOpenOrComment({ api, actor, scope: { projectId } }: Context) {
	return hostedCapabilities(await api.getProject(actor, projectId), projectId).comments;
}

export async function read(c: Context) {
	const { actor, part, scope, projection, api } = c;
	const { projectId, branch, commit, version } = scope;
	const canComment = await checkCanOpenOrComment(c);
	const query = { entityId: part, branch, commit };
	const detail = await projection.entity(actor, projectId, query);
	const design = detail.versions.find((d) => d.version === version);
	if (!design) return hubFail('revision-mismatch');
	const consumers = await affected(c);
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

export function commentTarget(
	view: Awaited<ReturnType<typeof read>>,
	action: Extract<Change, { action: 'comment' }>
) {
	const original = view.threads.find((t) => t.id === action.threadId);
	if (original && action.target) return hubFail('anchor-conflict');
	const target = original?.target ?? action.target ?? null;
	if (target && !App.published(view.design.images, target)) return hubFail('revision-mismatch');
	return target;
}

export function agentBody(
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
