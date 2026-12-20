import { verifyCommentVersionEvidence } from './CommentsServerFactory.relay';
import type {
	AppliedCommentStatus,
	ApplyStatusIntentInput,
	CheckScopedAccessInput,
	CommentProjectRecord,
	CommentsScopedAccess,
	CommentsServerErrorCode,
	CommentsServerResult,
	CommentServerStatus,
	ProjectCommentsInput,
	ProjectedCommentsResult,
	StoredCommentRecord,
	StoredCommentReply
} from './CommentsServerFactory.types';

const READ_ONLY_ROLES = new Set(['viewer', 'reader', 'readonly', 'read-only', 'guest', 'observer']);

/** Typed failure helper for CommentsServerFactory results. */
export const commentsServerFail = <T>(
	code: CommentsServerErrorCode,
	message: string,
	status?: CommentServerStatus
): CommentsServerResult<T> =>
	status ? { ok: false, code, message, status } : { ok: false, code, message };

const matchesAllowedHost = (host: string | null, allowed: readonly string[]): boolean => {
	if (!allowed.length || !host) return false;
	const target = host.trim().toLowerCase();
	return allowed.some((entry) => entry.trim().toLowerCase() === target);
};

const isProjectMember = (
	project: CommentProjectRecord | null | undefined,
	actorId: string
): boolean =>
	Boolean(
		project?.id.trim() &&
		actorId &&
		(project.ownerId === actorId || project.memberIds.includes(actorId))
	);

const isReadOnly = (roles: readonly string[] = []) =>
	roles.length > 0 && roles.every((r) => READ_ONLY_ROLES.has(r.trim().toLowerCase()));

const hostOf = (value?: string) => value?.trim() || null;

const hostScopeAllowed = (host: string | null, input: CheckScopedAccessInput): boolean =>
	matchesAllowedHost(host, input.project?.allowedHosts ?? []) &&
	(input.requester?.allowedHosts === undefined ||
		matchesAllowedHost(host, input.requester.allowedHosts));

function validateAccessScope(input: CheckScopedAccessInput): CommentsServerResult<string> {
	const actorId = input.requester?.id.trim() ?? '';
	if (!actorId) return commentsServerFail('SCOPE_UNAUTHORIZED', 'Requester identity is missing.');
	if (!isProjectMember(input.project, actorId)) {
		return commentsServerFail('PROJECT_FORBIDDEN', 'Requester may not open this project.');
	}
	return hostScopeAllowed(hostOf(input.selection.host), input)
		? { ok: true, data: actorId }
		: commentsServerFail('SCOPE_UNAUTHORIZED', 'Scoped host is not authorized.');
}

/** Verifies project membership, host authorization, write role and expected revision. */
export function checkScopedAccess(
	input: CheckScopedAccessInput
): CommentsServerResult<CommentsScopedAccess> {
	const scope = validateAccessScope(input);
	if (!scope.ok) return scope;
	const project = input.project!;
	const write = input.selection.write === true;
	const expected = hostOf(input.selection.expectedRevision);
	if (write && isReadOnly(input.requester?.roles)) {
		return commentsServerFail('SCOPE_UNAUTHORIZED', 'Requester lacks write permission.');
	}
	if (expected && expected !== project.revision) {
		return commentsServerFail('REVISION_CONFLICT', 'Write does not match the current revision.');
	}
	const actorKind = input.requester?.kind === 'agent' ? 'agent' : 'person';
	return {
		ok: true,
		data: {
			authorized: true,
			requesterId: scope.data,
			actorKind,
			projectId: project.id,
			host: hostOf(input.selection.host),
			revision: project.revision,
			expectedRevision: expected,
			write
		}
	};
}

function compareComments(a: StoredCommentRecord, b: StoredCommentRecord): number {
	const byTime = a.createdAt.localeCompare(b.createdAt);
	if (byTime !== 0) return byTime;
	const bySeq = (a.sequence ?? 0) - (b.sequence ?? 0);
	return bySeq !== 0 ? bySeq : a.id.localeCompare(b.id);
}

function matchesSelection(
	record: {
		projectId: string;
		partId: string;
		pageId: string;
		versionId: string;
		visible: boolean;
	},
	projectId: string,
	selection: ProjectCommentsInput['selection']
): boolean {
	if (!record.visible || record.projectId !== projectId) return false;
	if (selection.partId && record.partId !== selection.partId) return false;
	if (selection.pageId && record.pageId !== selection.pageId) return false;
	if (selection.versionId && record.versionId !== selection.versionId) return false;
	return true;
}

/** Projects visible comments and replies for the scoped part, page and version. */
export function projectComments(
	input: ProjectCommentsInput
): CommentsServerResult<ProjectedCommentsResult> {
	const access = input.scopedAccess;
	if (!access || access.authorized !== true) {
		return { ok: true, data: { comments: [], replies: [] } };
	}
	if (access.expectedRevision && access.expectedRevision !== access.revision) {
		return commentsServerFail('REVISION_CONFLICT', 'Revision does not match current version.');
	}
	const ordered = [...input.comments].sort(compareComments);
	const comments: Omit<StoredCommentRecord, 'replies'>[] = [];
	const replies: StoredCommentReply[] = [];
	for (const entry of ordered) {
		if (!matchesSelection(entry, access.projectId, input.selection)) continue;
		const { replies: nested = [], ...rest } = entry;
		comments.push(rest);
		for (const reply of nested) {
			if (matchesSelection(reply, access.projectId, input.selection)) replies.push(reply);
		}
	}
	return { ok: true, data: { comments, replies } };
}

function inferStatus(replies: readonly StoredCommentReply[]): CommentServerStatus {
	const visible = replies.filter((r) => r.visible && r.body.trim().length > 0);
	if (visible.some((r) => r.authorKind === 'agent')) return 'answered';
	return visible.length > 0 ? 'updated' : 'working';
}

function checkVersionClaim(input: ApplyStatusIntentInput): CommentsServerResult<true> {
	if (input.updatedVersion === undefined) return { ok: true, data: true };
	const taskId = input.taskReceipt?.taskId ?? input.comment.taskReceipt?.taskId;
	const ev = verifyCommentVersionEvidence(input.verifiedEvidence, {
		projectId: input.comment.projectId,
		commentId: input.comment.id,
		revision: input.scopedAccess.revision,
		taskId,
		version: input.updatedVersion
	});
	return ev.ok ? { ok: true, data: true } : commentsServerFail('REVISION_CONFLICT', ev.message);
}

function checkStatusRules(
	input: ApplyStatusIntentInput,
	target: CommentServerStatus
): CommentsServerResult<true> {
	const isAgent = input.scopedAccess.actorKind === 'agent';
	const touchesResolved = target === 'resolved' || input.comment.status === 'resolved';
	if (isAgent && touchesResolved) {
		return commentsServerFail('AGENT_RESOLVE_FORBIDDEN', 'Only people may resolve comments.');
	}
	if (input.noAgentFree && target === 'working') {
		return commentsServerFail(
			'NO_AGENT_FREE',
			'No agent is free; comment kept waiting.',
			'waiting'
		);
	}
	return checkVersionClaim(input);
}

function checkStatusAccess(input: ApplyStatusIntentInput): CommentsServerResult<true> {
	const access = input.scopedAccess;
	if (!access.authorized || input.comment.projectId !== access.projectId) {
		return commentsServerFail('PROJECT_FORBIDDEN', 'Comment is outside the scoped project.');
	}
	const expected = input.expectedRevision?.trim() || access.expectedRevision;
	return expected && expected !== access.revision
		? commentsServerFail('REVISION_CONFLICT', 'Stale revision rejected.')
		: { ok: true, data: true };
}

/** Projects working/updated/answered/resolved status; refuses agent-initiated resolution. */
export function applyStatusIntent(
	input: ApplyStatusIntentInput
): CommentsServerResult<AppliedCommentStatus> {
	const accessCheck = checkStatusAccess(input);
	if (!accessCheck.ok) return accessCheck;
	const replies = input.replies ?? input.comment.replies ?? [];
	const status = input.desiredStatus ?? inferStatus(replies);
	const rule = checkStatusRules(input, status);
	if (!rule.ok) return rule;
	return {
		ok: true,
		data: {
			commentId: input.comment.id,
			status,
			previousStatus: input.comment.status,
			changed: status !== input.comment.status,
			by: input.scopedAccess.actorKind,
			revision: input.scopedAccess.revision
		}
	};
}

export { deriveCommentIntentKey, makeTaskIntent } from './CommentsServerFactory.intents';
export * from './CommentsServerFactory.relay';
