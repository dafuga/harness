import {
	assertRev,
	assertScope,
	buildDraft,
	CommentsFactoryError,
	parseVersion,
	scopeCommentTarget,
	toThread,
	txt
} from './CommentsFactory';
import type {
	CommentScopedTarget,
	CommentsViewProjection,
	CommentTaskInput,
	ProjectCommentsViewInput,
	ProjectCommentThreadInput,
	ProjectCommentThreadResult,
	ProjectWaitingWorkInput,
	WaitingWorkItem
} from './CommentsFactory.types';

/** Projects comment threads, markers and local unsent draft text for a scoped target. */
export function projectCommentThread(input: ProjectCommentThreadInput): ProjectCommentThreadResult {
	const t = input.scopedTarget;
	if (!t || t.authorized !== true || !txt(t.partId)) {
		throw new CommentsFactoryError('PICKED_PART_GONE', 'Scoped target is missing.');
	}
	const existing = input.comments
		.map((c) => toThread(c, t))
		.filter((c) => c.projectId === t.projectId);
	const draft = buildDraft(t, input.draft, existing);
	const commentThreads =
		draft && !existing.some((c) => c.id === draft.id) ? [...existing, draft] : existing;
	const scope = {
		anchoredTo: t.anchoredTo,
		designVersion: t.designVersion,
		environment: t.environment,
		appVersion: t.appVersion,
		revision: t.revision
	};
	const markers = commentThreads.map((c, i) => ({
		id: `marker-${t.partId}-${i + 1}`,
		threadId: c.id,
		partId: c.partId,
		pageId: c.pageId,
		...scope,
		label: c.text.slice(0, 80),
		status: c.status,
		sent: c.sent,
		localOnly: c.localOnly
	}));
	const unsentOnDevice = draft && !draft.sent ? draft : (existing.find((c) => !c.sent) ?? null);
	return {
		commentThreads,
		markers,
		unsentOnDevice,
		openKeyboard: input.draft?.microphoneAllowed === false
	};
}

const CLOSED = new Set(['done', 'completed', 'closed', 'cancelled', 'canceled', 'resolved']);
const WAITING = new Set(['', 'open', 'todo', 'needs-review', 'blocked', 'waiting-for-you']);

const isWaitingTask = (task: CommentTaskInput) => {
	const s = task.status?.trim().toLowerCase() ?? '';
	const w = task.waitingFor?.trim().toLowerCase() ?? '';
	return (
		!CLOSED.has(s) && (s.includes('waiting') || w === 'you' || w === 'human' || WAITING.has(s))
	);
};

const toWaitingTask = (task: CommentTaskInput): WaitingWorkItem => ({
	id: task.id,
	kind: 'task',
	title: task.title.trim() || 'Untitled task',
	reason: task.reason?.trim() ?? '',
	status: 'waiting-for-you',
	...(task.sourceThreadId ? { sourceThreadId: task.sourceThreadId } : {})
});

const collectTasks = (
	tasks: readonly CommentTaskInput[],
	seen: Set<string>,
	covered: Set<string>
): WaitingWorkItem[] =>
	tasks
		.filter((t) => isWaitingTask(t) && !seen.has(t.id))
		.map((t) => {
			seen.add(t.id);
			if (t.sourceThreadId) covered.add(t.sourceThreadId);
			return toWaitingTask(t);
		});

const blockedThreads = (
	threads: ProjectWaitingWorkInput['commentThreads'],
	covered: Set<string>,
	strict?: boolean
) =>
	threads
		.filter((th) => !th.agentCanMakeChange && !CLOSED.has(th.status) && !covered.has(th.id))
		.map((th) => {
			if (strict) {
				throw new CommentsFactoryError(
					'AGENT_CANNOT_MAKE_CHANGE',
					th.reason || 'Agent cannot make the change.'
				);
			}
			return {
				id: th.id,
				kind: 'thread' as const,
				title: th.title.trim() || th.text.slice(0, 80) || 'Comment',
				reason: th.reason.trim() || 'Agent cannot make the change.',
				status: 'waiting-for-you' as const
			};
		});

/** Projects tasks made from comments and blocked threads into what waits for the user. */
export function projectWaitingWork(input: ProjectWaitingWorkInput): readonly WaitingWorkItem[] {
	if (input.strict && input.markers.some((m) => m.picked === true && m.exists === false)) {
		throw new CommentsFactoryError('PICKED_PART_GONE', 'Picked marker is gone in this version.');
	}
	const seen = new Set<string>();
	const covered = new Set<string>();
	const tasks = collectTasks(input.tasksMadeFromThem, seen, covered);
	return [
		...tasks,
		...blockedThreads(input.commentThreads, covered, input.strict).filter((th) => !seen.has(th.id))
	];
}

function pageFallbackTarget(input: ProjectCommentsViewInput, err: unknown): CommentScopedTarget {
	const pageId = txt(input.pickedPart?.pageId);
	if (!(err instanceof CommentsFactoryError) || err.code !== 'PICKED_PART_GONE' || !pageId) {
		throw err;
	}
	const { projectId, host, expected } = assertScope(input);
	const revision = txt(input.target?.revision) ?? txt(input.pickedPart?.revision);
	assertRev(expected, revision);
	return {
		id: pageId,
		partId: pageId,
		pageId,
		name: pageId,
		...parseVersion(input.target),
		projectId,
		host,
		revision,
		authorized: true,
		anchoredTo: 'page',
		fallbackReason: 'PICKED_PART_GONE',
		idempotencyKey: txt(input.idempotencyKey)
	};
}

/** UI-safe pipeline honoring CommentsFactory fallbacks (keyboard, page anchor, open reason). */
export function projectCommentsView(input: ProjectCommentsViewInput): CommentsViewProjection {
	const openKeyboard =
		input.microphoneAllowed === false || input.draft?.microphoneAllowed === false;
	let scopedTarget: CommentScopedTarget;
	try {
		scopedTarget = scopeCommentTarget({ ...input, microphoneAllowed: true });
	} catch (err) {
		scopedTarget = pageFallbackTarget(input, err);
	}
	const projected = projectCommentThread({
		scopedTarget,
		draft: input.draft,
		comments: input.comments
	});
	const whatWaitsForYou = projectWaitingWork({
		commentThreads: projected.commentThreads,
		markers: projected.markers,
		tasksMadeFromThem: input.tasksMadeFromThem ?? []
	});
	return { ...projected, scopedTarget, whatWaitsForYou, openKeyboard };
}
