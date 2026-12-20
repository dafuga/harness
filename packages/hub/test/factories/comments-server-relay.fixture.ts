import { TrackerSyncAuthService } from '../../../../src/services/networking-security/TrackerSyncAuthService';
import { COMMENT_TASKS_OWNER_PATH } from '../../src/lib/factories/CommentsServerFactory';
import type {
	CommentTaskReceipt,
	CommentVersionEvidence
} from '../../src/lib/factories/CommentsServerFactory.relay.types';
import type { CommentProjectRecord } from '../../src/lib/factories/CommentsServerFactory.types';
import type { SessionRecord } from '../../src/models/accounts-access/HubAuthStore.types';
import type { CommentsBucket } from '../../src/routes/api/projects/[project]/comments/serveComments.types';
import type { FixtureState } from './comments-server-relay.fixture.types';

export const ORIGIN = 'https://hub.example';
export const TRACKER_ORIGIN = 'https://tracker.example';
export const TRACKER_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef';
export const NOW = 1_766_240_000_000;
export const RECORDED_AT = new Date(NOW).toISOString();
export const GATEWAY_JSON = JSON.stringify({
	origin: TRACKER_ORIGIN,
	node: 'daniel-primary-mbp',
	key: TRACKER_KEY
});

export const project: CommentProjectRecord = {
	id: 'proj-buildflexity',
	ownerId: 'owner-1',
	memberIds: ['agent-member'],
	allowedHosts: ['staging.buildflexity.example'],
	revision: 'rev-42',
	agents: [{ id: 'agent-bf-1', projectId: 'proj-buildflexity', available: true }]
};

export const sessionFor = (id: string, kind: 'person' | 'agent' = 'person') => ({
	resolve: async () =>
		({
			id: `sess-${id}`,
			actor: { id, email: `${id}@example.com`, name: id, kind },
			kind: 'browser',
			resource: 'projects',
			createdAt: NOW - 1000,
			expiresAt: NOW + 60_000,
			revokedAt: null
		}) as unknown as SessionRecord
});

export function makeBucket(): { bucket: CommentsBucket; raw: Map<string, string> } {
	const data = new Map<string, { text: string; etag: string }>();
	const raw = new Map<string, string>();
	let seq = 0;
	return {
		raw,
		bucket: {
			async get(key) {
				const row = data.get(key);
				return row ? { etag: row.etag, text: async () => row.text } : null;
			},
			async put(key, value, options) {
				const existing = data.get(key);
				if (options?.onlyIf?.etagDoesNotMatch === '*' && existing) return null;
				if (options?.onlyIf?.etagMatches && existing?.etag !== options.onlyIf.etagMatches) {
					return null;
				}
				const etag = `etag-${++seq}`;
				data.set(key, { text: value, etag });
				raw.set(key, value);
				return { key, etag };
			}
		}
	};
}

export function makeEvidence(overrides: Partial<CommentVersionEvidence> = {}) {
	return {
		kind: 'build' as const,
		ref: 'build-9f3c2ab',
		verifiedAt: RECORDED_AT,
		verified: true as const,
		version: '2.15.2',
		taskId: 'tsk-46xrp0-01',
		projectId: project.id,
		commentId: 'cmt-compare-01',
		revision: project.revision,
		...overrides
	};
}

export const postComment = (path: string, body: unknown) =>
	new Request(`${ORIGIN}${path}`, {
		method: 'POST',
		headers: { origin: ORIGIN, 'content-type': 'application/json' },
		body: JSON.stringify(body)
	});

export const basePayload = (overrides: Record<string, unknown> = {}) => ({
	commentId: 'cmt-compare-01',
	partId: 'part-download-bar',
	pageId: 'page-downloads',
	versionId: 'staging::2.15.1',
	body: 'Make download progress\n\x07 clearer $(rm -rf /)',
	expectedRevision: project.revision,
	host: 'staging.buildflexity.example',
	idempotencyKey: 'cmp-key-0001',
	...overrides
});

function handleFixturePost(state: FixtureState, body: string): Response {
	state.postCount += 1;
	if (state.nextPostFailure !== null) {
		const code = state.nextPostFailure;
		state.nextPostFailure = null;
		return Response.json({ error: 'upstream-error' }, { status: code });
	}
	const parsed = JSON.parse(body) as Record<string, unknown>;
	state.postBodies.push(parsed);
	const key = String(parsed.idempotencyKey);
	const prior = state.receipts.get(key);
	if (prior) return Response.json({ ...prior, replayed: true }, { status: 200 });
	const receipt: CommentTaskReceipt = {
		receiptId: `rcpt-${state.postCount}`,
		taskId: `tsk-46xrp0-0${state.postCount}`,
		idempotencyKey: key,
		projectId: String(parsed.projectId),
		commentId: String(parsed.commentId),
		revision: String(parsed.revision),
		state: 'working',
		replayed: false,
		recordedAt: RECORDED_AT,
		...(typeof parsed.compareVersion === 'string' ? { compareVersion: parsed.compareVersion } : {})
	};
	state.receipts.set(key, receipt);
	return Response.json(receipt, { status: 202 });
}

function isAuthorizedFixture(auth: TrackerSyncAuthService, req: Request, body: string): boolean {
	const url = new URL(req.url);
	const pathAndQuery = `${url.pathname}${url.search}`;
	return (
		url.pathname === COMMENT_TASKS_OWNER_PATH &&
		req.headers.get('x-tracker-node') === 'daniel-primary-mbp' &&
		auth.verify(
			{ method: req.method, pathAndQuery, body },
			req.headers.get('authorization') ?? undefined,
			NOW
		)
	);
}

/** Creates an in-memory Tracker owner endpoint verified by the real TrackerSyncAuthService. */
export function makeTrackerFixture() {
	const auth = new TrackerSyncAuthService(TRACKER_KEY);
	const state: FixtureState = {
		receipts: new Map(),
		postBodies: [],
		postCount: 0,
		getCount: 0,
		nextPostFailure: null
	};
	const fetcher: typeof fetch = async (input, init) => {
		const req = new Request(typeof input === 'string' ? input : input.toString(), init);
		const body = req.method === 'POST' ? await req.text() : '';
		if (!isAuthorizedFixture(auth, req, body)) {
			return Response.json({ error: 'unauthorized' }, { status: 401 });
		}
		if (req.method === 'POST') return handleFixturePost(state, body);
		state.getCount += 1;
		const key = new URL(req.url).searchParams.get('idempotencyKey') ?? '';
		const receipt = state.receipts.get(key);
		return receipt
			? Response.json(receipt, { status: 200 })
			: Response.json({ error: 'not-found' }, { status: 404 });
	};
	return {
		fetcher,
		receipts: state.receipts,
		postBodies: state.postBodies,
		stats: () => ({ postCount: state.postCount, getCount: state.getCount }),
		failNextPost: (status: number) => {
			state.nextPostFailure = status;
		}
	};
}
