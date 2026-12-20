import { commentsServerFail } from './CommentsServerFactory';
import type {
	AgentWakeIntentItem,
	CommentProjectRecord,
	CommentsServerResult,
	CommentTaskBundle,
	MakeTaskIntentInput,
	StoredCommentRecord,
	TaskIntentItem
} from './CommentsServerFactory.types';

const KEY_RE = /^[A-Za-z0-9._:-]{8,128}$/;
const hashText = (value: string) => {
	let hash = 5381;
	for (let i = 0; i < value.length; i++) hash = (((hash << 5) + hash) ^ value.charCodeAt(i)) >>> 0;
	return hash.toString(36);
};

/** Computes a deterministic idempotency key for comment task and wake intents. */
export function deriveCommentIntentKey(
	projectId: string,
	revision: string,
	commentIds: readonly string[],
	supplied?: string
): string {
	const cleaned = supplied?.trim();
	return cleaned && KEY_RE.test(cleaned)
		? cleaned
		: `cmt-${hashText([projectId, revision, ...commentIds].join('|'))}`;
}

function pickProjectAgent(project: CommentProjectRecord): CommentsServerResult<string> {
	if (project.agentResolveForbidden) {
		return commentsServerFail('AGENT_RESOLVE_FORBIDDEN', 'Resolving an agent is forbidden.');
	}
	const candidates = (project.agents ?? []).filter((a) => a.projectId === project.id);
	if (candidates.some((a) => a.forbidden)) {
		return commentsServerFail('AGENT_RESOLVE_FORBIDDEN', 'Project agent access is forbidden.');
	}
	const free = candidates.find((a) => a.available);
	return free
		? { ok: true, data: free.id }
		: commentsServerFail('NO_AGENT_FREE', 'No agent is free; comment kept waiting.', 'waiting');
}

function selectTargetComments(
	input: MakeTaskIntentInput
): CommentsServerResult<StoredCommentRecord[]> {
	const req = input.selection.commentIds;
	const visible = (
		req?.length ? input.comments.filter((c) => req.includes(c.id)) : [...input.comments]
	).filter((c) => c.visible);
	if (!visible.length) {
		return commentsServerFail('SCOPE_UNAUTHORIZED', 'No visible comments match selection.');
	}
	if (visible.some((c) => c.projectId !== input.scopedAccess.projectId)) {
		return commentsServerFail('PROJECT_FORBIDDEN', 'Comment belongs to another project.');
	}
	const { partId, pageId } = input.selection;
	if (visible.some((c) => (partId && c.partId !== partId) || (pageId && c.pageId !== pageId))) {
		return commentsServerFail('SCOPE_UNAUTHORIZED', 'Comment is outside the selected scope.');
	}
	visible.sort(
		(a, b) =>
			a.createdAt.localeCompare(b.createdAt) ||
			(a.sequence ?? 0) - (b.sequence ?? 0) ||
			a.id.localeCompare(b.id)
	);
	return { ok: true, data: visible };
}

function buildBundle(
	chosen: readonly StoredCommentRecord[],
	ctx: { key: string; agentId: string; requesterId: string; revision: string }
): CommentTaskBundle {
	const meta = { revision: ctx.revision, typedIntentOnly: true as const, liveCall: false as const };
	const taskIntents: TaskIntentItem[] = chosen.map((c, order) => ({
		id: `task-intent:${c.projectId}:${c.id}`,
		idempotencyKey: `task:${ctx.key}:${c.id}`,
		kind: 'make-task-intent',
		factory: 'TasksServerFactory',
		projectId: c.projectId,
		commentId: c.id,
		partId: c.partId,
		pageId: c.pageId,
		versionId: c.versionId,
		requesterId: ctx.requesterId,
		order,
		title: c.title?.trim() || c.body.trim().slice(0, 80),
		body: c.body.trim(),
		...meta
	}));
	const agentWakeIntents: AgentWakeIntentItem[] = taskIntents.map((t) => ({
		id: `agent-wake:${t.projectId}:${ctx.agentId}:${t.commentId}`,
		idempotencyKey: `wake:${ctx.key}:${t.commentId}`,
		kind: 'agent-wake-intent',
		projectId: t.projectId,
		agentId: ctx.agentId,
		taskIntentId: t.id,
		commentId: t.commentId,
		partId: t.partId,
		order: t.order,
		...meta
	}));
	return {
		idempotencyKey: ctx.key,
		projectId: chosen[0].projectId,
		agentId: ctx.agentId,
		commentIds: chosen.map((c) => c.id),
		taskIntents,
		agentWakeIntents,
		replayed: false,
		...meta
	};
}

function checkWriteAccess(input: MakeTaskIntentInput): CommentsServerResult<true> {
	const access = input.scopedAccess;
	if (!access.authorized || access.projectId !== input.project.id) {
		return commentsServerFail('PROJECT_FORBIDDEN', 'Requester may not act on this project.');
	}
	if (!access.write) return commentsServerFail('SCOPE_UNAUTHORIZED', 'Write permission required.');
	if (access.expectedRevision && access.expectedRevision !== input.project.revision) {
		return commentsServerFail('REVISION_CONFLICT', 'Stale revision rejected.');
	}
	return { ok: true, data: true };
}

/** Creates idempotent typed task and agent-wake intents for scoped comments in order. */
export function makeTaskIntent(
	input: MakeTaskIntentInput
): CommentsServerResult<CommentTaskBundle> {
	const auth = checkWriteAccess(input);
	if (!auth.ok) return auth;
	const chosen = selectTargetComments(input);
	if (!chosen.ok) return chosen;
	const commentIds = chosen.data.map((c) => c.id);
	const key = deriveCommentIntentKey(
		input.project.id,
		input.project.revision,
		commentIds,
		input.idempotencyKey
	);
	const prior = input.existingBundles?.[key];
	if (prior) {
		const same =
			prior.projectId === input.project.id &&
			prior.revision === input.project.revision &&
			prior.commentIds.length === commentIds.length &&
			prior.commentIds.every((id, i) => id === commentIds[i]);
		return same
			? { ok: true, data: { ...prior, replayed: true } }
			: commentsServerFail('REVISION_CONFLICT', 'Idempotency key reused for different payload.');
	}
	const agent = pickProjectAgent(input.project);
	if (!agent.ok) return agent;
	return {
		ok: true,
		data: buildBundle(chosen.data, {
			key,
			agentId: agent.data,
			requesterId: input.scopedAccess.requesterId,
			revision: input.project.revision
		})
	};
}
