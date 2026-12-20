import { scopeCommentTarget } from '../../../../../hub/src/lib/factories/CommentsFactory';
import { sanitizeAppUrl } from '../../../components/projects-sessions/hub-home/BrowserBar';
import type { AppEnvironmentItem } from '../../../components/projects-sessions/hub-home/BrowserBar.types';
import type {
	AppCommentsFailureReason,
	AppCommentsLoadOptions,
	AppCommentsLoadResult,
	AppCommentWriteOptions,
	AppCommentWriteReceipt,
	CommentScopeResult,
	ResolvedCommentScope,
	VerifiedCommentTarget
} from './appViewerAdapter.types';
import {
	LIST_COMMENTS_SCHEMA,
	projectAppCommentMessages,
	verifyCreateCommentReceipt,
	verifyReplyCommentReceipt
} from './appViewerCommentsSchema';
const KEY_RE = /^[A-Za-z0-9._:-]{8,128}$/;
const normalizeHosts = (hosts?: readonly string[]) =>
	hosts?.map((entry) => entry.trim().toLowerCase()).filter(Boolean);
const failComments = (
	env: AppEnvironmentItem,
	reason: AppCommentsFailureReason,
	message: string,
	status?: number
): AppCommentsLoadResult => ({
	ok: false,
	reason,
	message,
	ownerGated: status === 401 || status === 403 || status === 404,
	comments: {
		environmentId: env.id,
		version: env.version,
		messages: [],
		canComment: false,
		openCount: 0
	},
	...(status === undefined ? {} : { status })
});
// A deployed build uses the full commit and base-36 build time to fit the 64-character scope.
export function appCommentVersionId(
	env: Pick<AppEnvironmentItem, 'id' | 'version'>
): string | null {
	const id = env.id.trim();
	const version = env.version
		.trim()
		.replace(
			/^\d+\.\d+\.\d+-([a-f0-9]{40})\.(\d{13})$/,
			(_, sha, ms) => sha + '.' + Number(ms).toString(36)
		);
	const key = id ? `${id}::${version || 'unversioned'}` : '';
	return key && key.length <= 64 ? key : null;
}
function resolveHost(
	address: string | null | undefined,
	hosts?: readonly string[]
): { ok: true; host: string | null } | { ok: false } {
	if (!address) return hosts?.length ? { ok: false } : { ok: true, host: null };
	if (hosts !== undefined && hosts.length === 0) return { ok: false };
	const check = sanitizeAppUrl(address, hosts);
	return check.ok ? { ok: true, host: check.host } : { ok: false };
}
function resolveScope(options: {
	projectId: string;
	environment: AppEnvironmentItem;
	revision?: string | null;
	allowedHosts?: readonly string[];
}): CommentScopeResult {
	const projectId = options.projectId.trim();
	const revision = (options.revision ?? options.environment.revision ?? '').trim();
	const versionId = appCommentVersionId(options.environment);
	if (!projectId || !revision || !versionId) return { ok: false, reason: 'missing-scope' };
	const hosts = normalizeHosts(options.allowedHosts);
	const checked = resolveHost(options.environment.address, hosts);
	return checked.ok
		? { ok: true, projectId, revision, versionId, host: checked.host, hosts }
		: { ok: false, reason: 'host-blocked' };
}
function mapStatusFailure(env: AppEnvironmentItem, status: number): AppCommentsLoadResult {
	const map: Record<number, [AppCommentsFailureReason, string]> = {
		404: ['not-found', 'Comments are unavailable for this account.'],
		401: ['unauthorized', 'Not authorized to read comments.'],
		403: ['unauthorized', 'Not authorized to read comments.'],
		409: ['revision-conflict', 'Comment revision does not match.']
	};
	const [reason, msg] = map[status] ?? ['unavailable', 'Comments are currently unavailable.'];
	return failComments(env, reason, msg, status);
}
function buildListQuery(
	scope: ResolvedCommentScope,
	options: AppCommentsLoadOptions
): URLSearchParams {
	const query = new URLSearchParams({ version: scope.versionId });
	if (scope.host) query.set('host', scope.host);
	if (options.partId?.trim()) query.set('part', options.partId.trim());
	if (options.pageId?.trim()) query.set('page', options.pageId.trim());
	return query;
}

/** Reads owner-scoped app comments from CommentsServerFactory and projects via CommentsFactory. */
export async function readProjectAppComments(
	options: AppCommentsLoadOptions
): Promise<AppCommentsLoadResult> {
	const scope = resolveScope(options);
	if (!scope.ok) return failComments(options.environment, scope.reason, 'Scope is not allowed.');
	const query = buildListQuery(scope, options);
	const url = `/api/projects/${encodeURIComponent(scope.projectId)}/comments?${query}`;
	let response: Response;
	try {
		response = await (options.fetcher ?? fetch)(url, {
			method: 'GET',
			credentials: 'same-origin'
		});
	} catch {
		return failComments(options.environment, 'unavailable', 'Comments are currently unavailable.');
	}
	if (!response.ok) return mapStatusFailure(options.environment, response.status);
	try {
		const parsed = LIST_COMMENTS_SCHEMA.safeParse(await response.json());
		const projected = parsed.success
			? projectAppCommentMessages(parsed.data, scope, options)
			: null;
		if (!projected) {
			return failComments(options.environment, 'invalid-response', 'Comment response invalid.');
		}
		const { id: environmentId, version } = options.environment;
		return {
			ok: true,
			ownerGated: false,
			revision: scope.revision,
			versionId: scope.versionId,
			comments: { environmentId, version, ...projected, canComment: true }
		};
	} catch {
		return failComments(options.environment, 'invalid-response', 'Comment response invalid.');
	}
}

function assertValidSubmission(options: AppCommentWriteOptions) {
	const { submission, environment: env } = options;
	const text = submission.text.trim();
	const key = submission.requestId.trim();
	if (!text || !KEY_RE.test(key)) throw new Error('Invalid comment payload.');
	if (submission.environmentId !== env.id || submission.version !== env.version) {
		throw new Error('Comment scope mismatch.');
	}
	return { text, key, pageId: submission.page?.trim() || 'app' };
}

function verifyTarget(options: AppCommentWriteOptions): VerifiedCommentTarget {
	const { submission, environment: env } = options;
	const version = submission.compareVersion;
	if (version !== undefined && (submission.threadId || !/^[ebp]:.{1,78}$/.test(version)))
		throw new Error('Invalid comparison target.');
	const { text, key, pageId } = assertValidSubmission(options);
	const scope = resolveScope({
		projectId: submission.projectId,
		environment: env,
		revision: options.revision,
		allowedHosts: options.allowedHosts
	});
	if (!scope.ok) throw new Error('Comment scope is not allowed.');
	const partId = submission.part?.trim() || pageId;
	const appVersion = env.version.trim() || 'unversioned';
	scopeCommentTarget({
		pickedPart: { id: partId, pageId, revision: scope.revision },
		target: { environment: env.id, appVersion, revision: scope.revision },
		scope: {
			projectId: scope.projectId,
			authorized: true,
			host: scope.host,
			allowedHosts: scope.hosts,
			expectedRevision: scope.revision
		},
		idempotencyKey: key
	});
	return { scope, env, key, text, pageId, partId, threadId: submission.threadId?.trim() };
}

/** Submits an app comment or reply and verifies the returned CommentsServerFactory receipt. */
export async function submitProjectAppComment(
	options: AppCommentWriteOptions
): Promise<AppCommentWriteReceipt> {
	const target = verifyTarget(options);
	const { scope, key, text, pageId, partId, threadId } = target;
	const base = `/api/projects/${encodeURIComponent(scope.projectId)}/comments`;
	const url = threadId ? `${base}/${encodeURIComponent(threadId)}/reply` : base;
	const hostPart = scope.host ? { host: scope.host } : {};
	const { compareVersion } = options.submission;
	const body = threadId
		? { body: text, expectedRevision: scope.revision, ...hostPart, idempotencyKey: key }
		: {
				commentId: key,
				...(compareVersion || options.submission.sendToSession
					? { sendToSession: true, compareVersion }
					: {}),
				partId,
				pageId,
				versionId: scope.versionId,
				body: text,
				expectedRevision: scope.revision,
				...hostPart,
				idempotencyKey: key
			};
	const response = await (options.fetcher ?? fetch)(url, {
		method: 'POST',
		credentials: 'same-origin',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify(body)
	});
	if (!response.ok) throw new Error(`Comment request failed (${response.status}).`);
	const json = await response.json();
	return threadId
		? verifyReplyCommentReceipt(json, target)
		: verifyCreateCommentReceipt(json, target, compareVersion, options.submission.sendToSession);
}
