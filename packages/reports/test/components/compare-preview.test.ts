import { submitProjectAppComment } from '../../src/lib/projects-sessions/hub-home/appViewerComments';
import { makeCommentSender } from '../../src/components/projects-sessions/hub-home/AppPage';
import { afterEach, expect, test, vi } from 'vitest';
import {
	openReference,
	projectComparison,
	type Sources
} from '../../src/components/projects-sessions/hub-home/comparePreview';
const one = 'a'.repeat(64);
const two = one.slice(0, -1) + 'b';
const source: Sources = {
	ok: true,
	projectId: 'nudge',
	revision: 'current',
	buildsRevision: 'builds',
	comments: [],
	environments: [
		{ id: 'dev', version: 'v2', health: 'healthy', live: true },
		{ id: 'test', version: 'v1', health: 'healthy', live: true }
	],
	builds: [{ version: 'v1', commit: 'abc', note: '', builtAt: 'now', openable: true }],
	prototypeVersions: [one, two].map((revision, index) => ({
		planId: 'nudge',
		planTitle: 'Nudge',
		version: revision.slice(0, 8),
		revision,
		latest: index === 0
	}))
};
afterEach(() => vi.unstubAllGlobals());
test('historical selection retains all 64 characters even with identical version prefixes', async () => {
	const result = projectComparison(source, `p:nudge:${one}`, null, { sync: true, page: 'home' });
	expect(result.left.key).toBe(`p:nudge:${two}`);
	expect(result.right.key).toBe(`p:nudge:${one}`);
	expect(result.sameVersion).toBe(false);
	expect(result.leftPageIndex).toBe(0);
	const request = vi.fn(async () => new Response('', { status: 404 }));
	vi.stubGlobal('fetch', request);
	await expect(openReference(source, result.left.key)).rejects.toThrow();
	expect(request).toHaveBeenCalledWith(
		'/api/prototypes/imports?project=nudge&revision=' + two,
		expect.anything()
	);
});
test('selects the other running version for an app and keeps the current side fixed', () => {
	const view = projectComparison(source, 'e:dev', null, { sync: true, page: 'Tasks' });
	expect(view.left.key).toBe('e:test');
	expect(view.right.key).toBe('e:dev');
	expect(projectComparison(source, 'e:dev', 'b:v1', { sync: false, page: 'Tasks' }).left.kind).toBe(
		'build'
	);
});
test('rejects a stale build intent even when its version label matches', async () => {
	const intent = {
		action: 'open',
		method: 'POST',
		endpoint: '/open',
		projectId: 'nudge',
		version: 'v1',
		commit: 'different',
		address: 'https://preview.example.test',
		expectedRevision: 'builds',
		currentRevision: 'builds',
		idempotencyKey: 'one',
		replayed: false,
		typedIntentOnly: true,
		liveCall: false,
		executedProductionAction: false
	};
	vi.stubGlobal('fetch', async () => Response.json({ intent }));
	await expect(openReference(source, 'b:v1')).rejects.toThrow('Build changed');
	intent.commit = 'abc';
	await expect(openReference(source, 'b:v1')).resolves.toMatchObject({
		environment: { id: 'b:v1', version: 'v1', address: intent.address }
	});
});
test('never fetches an unlisted revision or a build marked unavailable', async () => {
	const request = vi.fn();
	vi.stubGlobal('fetch', request);
	await expect(openReference(source, 'p:nudge:missing')).rejects.toThrow();
	await expect(
		openReference({ ...source, builds: [{ ...source.builds[0]!, openable: false }] }, 'b:v1')
	).rejects.toThrow();
	expect(request).not.toHaveBeenCalled();
});

test('native prototype comparison uses only the project bridge, including historical content', async () => {
	const { loadComparison } =
		await import('../../src/components/projects-sessions/hub-home/comparePreview');
	const html = '<html><body>Older prototype</body></html>';
	const { createHash } = await import('node:crypto');
	const revision = createHash('sha256').update(html).digest('hex');
	const project = 'elan',
		name = 'Élan';
	const get = vi.fn(async (input: { history?: boolean }) =>
		input.history
			? {
					project,
					name,
					latestRevision: one,
					revisions: [one, revision].map((hash) => ({
						name,
						revision: hash,
						latest: hash === one,
						commentCount: 0,
						importedAt: null
					}))
				}
			: { project, name, revision, html, latest: false, latestRevision: one, messages: [] }
	);
	const network = vi.fn();
	vi.stubGlobal('fetch', network);
	const sources = await loadComparison(project, project, get);
	expect(sources?.prototypeVersions[1]?.revision).toBe(revision);
	const older = await openReference(sources!, `p:elan:${revision}`, undefined, get);
	expect(older).toMatchObject({ review: { html, revision, latest: false } });
	expect(get.mock.calls).toEqual([
		[{ method: 'GET', project, history: true }],
		[{ method: 'GET', project, revision }]
	]);
	expect(network).not.toHaveBeenCalled();
});

const environment = {
	id: 'dev',
	version: 'v2',
	revision: 'current',
	name: 'Dev',
	health: 'healthy',
	address: 'https://dev.example.test',
	state: 'ready',
	canBeOpened: 'yes'
} as const;
const requestId = 'req-comment-1';
const scope = {
	projectId: 'nudge',
	revision: 'current',
	versionId: 'dev::v2',
	pageId: 'home',
	partId: 'home'
};
const intent = { ...scope, commentId: requestId, id: 'intent-123' };
const submission = {
	projectId: scope.projectId,
	requestId,
	environmentId: 'dev',
	version: 'v2',
	page: 'home',
	text: 'Adjust spacing',
	compareVersion: 'b:123'
};

function created(compareVersion?: string) {
	const identity = {
		projectId: scope.projectId,
		revision: scope.revision,
		idempotencyKey: requestId
	};
	return Response.json({
		comment: {
			...scope,
			id: requestId,
			body: submission.text,
			authorId: 'owner',
			status: 'waiting',
			visible: true,
			createdAt: 'now'
		},
		bundle: {
			...identity,
			commentIds: [requestId],
			replayed: false,
			typedIntentOnly: true,
			liveCall: false,
			taskIntents: [intent]
		},
		receipt: compareVersion && {
			...identity,
			taskId: 'task-123',
			receiptId: 'receipt',
			state: 'queued',
			commentId: requestId,
			compareVersion
		}
	});
}

test('only comparison creates request a session, never replies', async () => {
	const submit = vi.fn(async (_value: unknown) => 'shared' as const);
	const post = makeCommentSender(submit, () => ({
		projectId: scope.projectId,
		env: environment,
		selectedPart: null,
		currentPage: 'other',
		comparison: { version: submission.compareVersion, page: 'home' }
	}));
	await post!(submission.text, requestId);
	expect(submit).toHaveBeenCalledWith(expect.objectContaining(submission));
	await post!(submission.text, requestId, 'reply');
	expect(submit.mock.calls.at(-1)?.[0]).not.toHaveProperty('compareVersion');
});

test('comparison dispatch needs a matching Tracker receipt even with a valid comment bundle', async () => {
	const send = (version?: string) =>
		submitProjectAppComment({
			submission,
			environment,
			allowedHosts: ['dev.example.test'],
			fetcher: async (_input, init) => {
				expect(JSON.parse(String(init?.body))).toMatchObject({
					sendToSession: true,
					compareVersion: 'b:123'
				});
				return created(version);
			}
		});
	await expect(send()).rejects.toThrow('Tracker receipt');
	await expect(send('b:456')).rejects.toThrow('Tracker receipt');
	await expect(send('b:123')).resolves.toMatchObject({ state: 'shared' });
});
