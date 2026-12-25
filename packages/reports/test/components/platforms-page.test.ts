import { expect, test } from 'vitest';
import {
	projectPlatforms,
	readPlatforms,
	partsFor,
	type Platform
} from '../../src/lib/projects-sessions/hub-home/PlatformsFactory';
import type { ProjectPart } from '../../src/lib/projects-sessions/hub-home/ProjectsFactory';
import { render } from 'svelte/server';
import PlatformsPage from '../../src/components/projects-sessions/hub-home/PlatformsPage.svelte';
import PlatformBadges from '../../src/components/projects-sessions/hub-home/PlatformBadges.svelte';
import SpotPicker from '../../src/components/projects-sessions/hub-home/SpotPicker.svelte';
import CommentBadge from '../../src/components/projects-sessions/hub-home/CommentBadge.svelte';
import { previewFetcher } from '../../src/lib/projects-sessions/hub-home/nativeProjectPreview';
import { submitProjectAppComment } from '../../src/lib/projects-sessions/hub-home/appViewerAdapter';
import CommentList from '../../src/components/projects-sessions/hub-home/CommentList.svelte';
const part = (id: string, category: ProjectPart['category']): ProjectPart => ({
	id,
	title: id,
	category,
	summary: '',
	status: 'Source'
});
const iosAdapter = [{ id: 'Phone', name: 'Phone', description: 'Phone adapter', path: 'phone' }];
const platforms: Platform[] = ['ios', 'macos', 'web', 'worker', 'cli', 'android'].map((id) => ({
	id,
	name: id,
	version: null,
	build: null,
	recordedAt: null,
	status: id === 'android' ? 'Not set up' : 'Set up',
	description: '',
	technology: id,
	path: id,
	adapters: id === 'ios' ? iosAdapter : []
}));
const parts = [
	part('HomePage', 'Pages'),
	part('Card', 'Components'),
	...['Projects', 'AgentsServer', 'PartsServer', 'Build'].map((n) =>
		part(n + 'Factory', 'Factories')
	)
];
test('shared UI, per-host services, tools, disabled platforms and adapter counts agree', async () => {
	const rows = await projectPlatforms(platforms, parts);
	const ids = (id: string) => rows.filter((r) => r.on.includes(id)).map((r) => r.part.id);
	expect(ids('ios')).toEqual(['HomePage', 'Card', 'ProjectsFactory', 'Phone']);
	expect(ids('web')).toEqual(['HomePage', 'Card', 'ProjectsFactory']);
	expect(ids('android')).toEqual([]);
	expect(ids('worker')).toEqual(['AgentsServerFactory', 'PartsServerFactory']);
	expect(ids('cli')).toEqual(['AgentsServerFactory', 'BuildFactory']);
	const checks = [
		['Adapters', 'only', 'phon', false, 1],
		['Pages', 'only', '', false, 0],
		['Pages', 'shared', '', true, 0]
	] as const;
	for (const [kind, scope, query, work, n] of checks)
		expect(partsFor(rows, 'ios', kind, { scope, query, work })).toHaveLength(n);
});
test('no platform projection crosses a project boundary', async () => {
	await expect(
		readPlatforms('harness', async () =>
			Response.json({ projectId: 'other', revision: 'v1', platforms })
		)
	).rejects.toThrow();
});
test('cards and matrix reflect the same active screens and adapters', async () => {
	const rows = await projectPlatforms(platforms, parts);
	const build = '963fd1ea4fd33ae499eab2a0ea8742d6b1a37eac';
	const web = {
		status: 'Live',
		version: '0.1.0-' + build + '.1797792400',
		build,
		recordedAt: '2026-12-20T18:48:00Z'
	};
	const live = platforms.map((p) => (p.id === 'web' ? { ...p, ...web } : p));
	const props = { platforms: live, rows, counts: new Map([['ios', 2]]), onOpen: () => {} };
	const html = render(PlatformsPage, { props }).body;
	expect(html.match(/data-part="PlatformCard"/g)).toHaveLength(6);
	for (const expected of '>Platforms<|factories. Adapters are written for one platform.|Runs as|Not set up|data-tone="ok">Live<|2 open comments|Commit 963fd1e|20 Dec|1 adapters on ios'.split(
		'|'
	))
		expect(html).toContain(expected);
	expect(html).not.toContain('on android');
	const detail = render(PlatformsPage, { props: { ...props, selected: 'ios' } }).body;
	for (const label of ['All platforms', 'Pages 1', 'Adapters 1', 'Only here', 'HomePage'])
		expect(detail).toContain(label);
	expect(
		render(PlatformBadges, { props: { platforms: platforms.slice(0, 3), choose: () => {} } }).body
	).toContain('Shared');
});
test('comment controls only show a badge when there is work and require a target', () => {
	const props = { open: () => {}, count: 0 };
	expect(render(CommentBadge, { props }).body).not.toContain('open comments');
	expect(render(CommentBadge, { props: { ...props, count: 2 } }).body).toContain('2 open comments');
	const picker = render(SpotPicker, {
		props: { initial: true, projectId: 'harness', partId: 'ios' }
	}).body;
	expect(picker).toContain('Whole item');
	expect(picker).not.toContain('Send to session');
});
test('native transport grants a project scoped platforms GET only', async () => {
	const calls: string[] = [];
	const fetcher = previewFetcher(
		{
			projectPreviewRequest: async (request) => {
				calls.push(request.path);
				return { status: 200, data: { projectId: 'harness', revision: 'r1', platforms } };
			}
		},
		'harness'
	)!;
	expect((await readPlatforms('harness', fetcher)).platforms).toHaveLength(6);
	await expect(readPlatforms('other', fetcher)).rejects.toThrow();
	await expect(fetcher('/api/projects/harness/platforms', { method: 'POST' })).rejects.toThrow();
	expect(calls).toHaveLength(1);
});
function proofFixture() {
	const requestId = 'request-ios-001';
	const [projectId, revision, partId, pageId] = ['harness', 'rev1', 'ios', 'ProjectsPage'];
	const meta = { projectId, revision, idempotencyKey: requestId };
	const base = { projectId, revision, versionId: 'web::v1', partId, pageId };
	const submission = {
		projectId,
		environmentId: 'web',
		version: 'v1',
		text: 'Whole item — Update',
		requestId,
		part: partId,
		page: pageId,
		sendToSession: true
	};
	const comment = {
		...base,
		id: requestId,
		authorId: 'owner',
		body: submission.text,
		status: 'waiting',
		visible: true,
		createdAt: '2026-12-20'
	};
	const bundle = {
		...meta,
		commentIds: [requestId],
		replayed: false,
		typedIntentOnly: true,
		liveCall: false,
		taskIntents: [{ ...base, id: 'intent', commentId: requestId }]
	};
	const receipt = {
		...meta,
		receiptId: 'received',
		taskId: 'task',
		commentId: requestId,
		state: 'queued'
	};
	return { submission, revision, comment, bundle, receipt, requestId };
}
test('a platform spot is sent only with an explicit intent and a matching tracker receipt', async () => {
	const { submission, revision, comment, bundle, receipt, requestId } = proofFixture();
	const send = (proof: unknown) =>
		submitProjectAppComment({
			submission,
			revision,
			environment: {
				id: 'web',
				name: 'Web',
				version: 'v1',
				state: 'ready',
				address: 'https://example.org',
				canBeOpened: 'yes'
			},
			allowedHosts: ['example.org'],
			fetcher: async (path, init) => {
				expect(path).toBe('/api/projects/harness/comments');
				expect(JSON.parse(String(init?.body))).toMatchObject({
					partId: 'ios',
					sendToSession: true,
					expectedRevision: revision
				});
				return Response.json({ comment, bundle, receipt: proof });
			}
		});
	await expect(send(undefined)).rejects.toThrow('Tracker receipt');
	await expect(send({ ...receipt, projectId: 'other' })).rejects.toThrow('Tracker receipt');
	await expect(send(receipt)).resolves.toMatchObject({ state: 'shared', commentId: requestId });
});
test('part comments reuse grouped threads with an external spot composer and no duplicate input', () => {
	const messages = ['Review iOS', 'On it'].map((text, i) => ({
		text,
		id: String(i),
		threadId: 'ios-review'
	}));
	const html = render(CommentList, {
		props: {
			review: { messages },
			draft: '',
			sending: false,
			send: async () => {},
			onThread: () => {}
		}
	}).body;
	for (const text of ['1 reply', 'Review iOS', 'On it', 'Reply']) expect(html).toContain(text);
	expect(html).not.toContain('This design is read-only');
	expect(html).not.toContain('<textarea');
});
test('the command line shares exactly the two services in the published matrix', async () => {
	const servers = ['Quota', 'Agents', 'Computers', 'Apps'].map((name) =>
		part(name + 'ServerFactory', 'Factories')
	);
	const rows = await projectPlatforms(platforms, servers);
	expect(rows.filter((r) => r.on.includes('cli')).map((r) => r.part.id)).toEqual([
		'AgentsServerFactory',
		'AppsServerFactory'
	]);
});
