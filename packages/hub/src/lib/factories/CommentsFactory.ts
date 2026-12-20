import type {
	CommentAttachment,
	CommentDraftInput,
	CommentPickedPartInput,
	CommentsFactoryErrorCode,
	CommentScopedTarget,
	CommentTargetVersionInput,
	CommentThread,
	CommentThreadInput,
	ScopeCommentTargetInput
} from './CommentsFactory.types';

/** Typed contract error thrown by strict CommentsFactory projections. */
export class CommentsFactoryError extends Error {
	readonly code: CommentsFactoryErrorCode;
	constructor(code: CommentsFactoryErrorCode, message: string) {
		super(message);
		this.name = 'CommentsFactoryError';
		this.code = code;
	}
}

const GONE = new Set(['gone', 'deleted', 'removed', 'missing', 'not-found', 'unavailable']);
export const txt = (v: string | number | null | undefined) =>
	v == null ? null : String(v).trim() || null;
const isGone = (p: CommentPickedPartInput) =>
	p.gone === true || p.exists === false || GONE.has(p.status?.trim().toLowerCase() ?? '');

function safeUri(raw?: string): string | undefined {
	const v = raw?.trim();
	if (!v || v.startsWith('/')) return v || undefined;
	try {
		const u = new URL(v);
		const ok = ['https:', 'http:', 'local:'].includes(u.protocol);
		return ok && !u.username && !u.password ? v : undefined;
	} catch {
		return undefined;
	}
}

const cleanAtt = (a: CommentAttachment, kind: 'photo' | 'file'): CommentAttachment => {
	const uri = safeUri(a.uri);
	const mimeType = a.mimeType?.trim();
	return {
		id: a.id.trim(),
		name: a.name.trim(),
		...(uri ? { uri } : {}),
		...(mimeType ? { mimeType } : {}),
		kind
	};
};

const hostOk = (host: string | null, allowed?: readonly string[]) =>
	!allowed?.length ||
	Boolean(host && allowed.some((e) => e.trim().toLowerCase() === host.toLowerCase()));

export function parseVersion(target: CommentTargetVersionInput | null | undefined) {
	const designVersion = txt(target?.designVersion);
	const environment = txt(target?.environment);
	const appVersion = txt(target?.appVersion);
	if (!designVersion && !(environment && appVersion)) {
		throw new CommentsFactoryError(
			'AGENT_CANNOT_MAKE_CHANGE',
			'Design version or environment and app version is required.'
		);
	}
	return {
		designVersion,
		environment,
		appVersion,
		resolution: designVersion ? ('design-version' as const) : ('environment-app-version' as const)
	};
}

export function assertScope(input: ScopeCommentTargetInput) {
	const projectId = txt(input.scope?.projectId);
	if (!projectId || input.scope?.authorized !== true) {
		throw new CommentsFactoryError('AGENT_CANNOT_MAKE_CHANGE', 'Scoped project is not authorized.');
	}
	const host = txt(input.scope.host);
	if (!hostOk(host, input.scope.allowedHosts)) {
		throw new CommentsFactoryError('AGENT_CANNOT_MAKE_CHANGE', 'Scoped host is not authorized.');
	}
	return { projectId, host, expected: txt(input.scope.expectedRevision) };
}

export const assertRev = (exp: string | null, rev: string | null) => {
	if (exp && rev && exp !== rev) {
		throw new CommentsFactoryError('AGENT_CANNOT_MAKE_CHANGE', 'Scoped revision does not match.');
	}
};

/** Strict contract entrypoint matching the CommentsFactory scope-comment-target step. */
export function scopeCommentTarget(input: ScopeCommentTargetInput): CommentScopedTarget {
	if (input.microphoneAllowed === false) {
		throw new CommentsFactoryError('MICROPHONE_NOT_ALLOWED', 'Microphone is not allowed.');
	}
	const { projectId, host, expected } = assertScope(input);
	const part = input.pickedPart;
	const partId = txt(part?.id);
	if (!part || !partId || isGone(part)) {
		throw new CommentsFactoryError('PICKED_PART_GONE', 'Picked part is gone in this version.');
	}
	const revision = txt(input.target?.revision) ?? txt(part.revision);
	assertRev(expected, revision);
	const base = { id: partId, partId, pageId: txt(part.pageId), name: txt(part.name) ?? partId };
	const auth = {
		projectId,
		host,
		revision,
		authorized: true as const,
		anchoredTo: 'part' as const
	};
	return {
		...base,
		...parseVersion(input.target),
		...auth,
		fallbackReason: null,
		idempotencyKey: txt(input.idempotencyKey)
	};
}

const buildAttachments = (raw: {
	photos?: readonly CommentAttachment[];
	files?: readonly CommentAttachment[];
}) => ({
	photos: (raw.photos ?? []).map((p) => cleanAtt(p, 'photo')),
	files: (raw.files ?? []).map((f) => cleanAtt(f, 'file'))
});

const threadFlags = (raw: CommentThreadInput) => {
	const unsent = raw.sent === false || raw.localOnly === true || raw.status === 'unsent';
	return {
		status: raw.status ?? (unsent ? ('unsent' as const) : ('open' as const)),
		sent: !unsent,
		localOnly: unsent,
		storedOnDevice: unsent || raw.storedOnDevice === true
	};
};

export function toThread(raw: CommentThreadInput, target: CommentScopedTarget): CommentThread {
	const text = raw.text.trim();
	return {
		id: raw.id.trim(),
		projectId: txt(raw.projectId) ?? target.projectId,
		partId: txt(raw.partId) ?? target.partId,
		pageId: txt(raw.pageId) ?? target.pageId,
		title: txt(raw.title) ?? (text.slice(0, 80) || 'Comment'),
		text,
		...buildAttachments(raw),
		...threadFlags(raw),
		agentCanMakeChange: raw.agentCanMakeChange !== false,
		reason: raw.reason?.trim() ?? ''
	};
}

export function buildDraft(
	target: CommentScopedTarget,
	draft: CommentDraftInput | null | undefined,
	existing: readonly CommentThread[]
): CommentThread | null {
	if (!draft) return null;
	const text = draft.text?.trim() ?? '';
	const att = buildAttachments(draft);
	if (!text && !att.photos.length && !att.files.length) return null;
	const key = JSON.stringify(att);
	const dup = existing.find(
		(t) => t.text === text && JSON.stringify({ photos: t.photos, files: t.files }) === key
	);
	if (dup) return dup;
	const head = {
		id: `thread-${target.partId}-${existing.length + 1}`,
		projectId: target.projectId,
		partId: target.partId,
		pageId: target.pageId
	};
	const flags = {
		status: 'unsent' as const,
		sent: false,
		localOnly: true,
		storedOnDevice: true,
		agentCanMakeChange: true,
		reason: ''
	};
	return { ...head, title: text.slice(0, 80) || 'Draft comment', text, ...att, ...flags };
}

export {
	projectCommentsView,
	projectCommentThread,
	projectWaitingWork
} from './CommentsFactory.waiting';
