import { expect, test } from 'vitest';
import { timelines } from '../src/lib/factories/TimelinesServerFactory';
import { hubHash } from '../src/utils/development-tooling/hubJson';
import { projectionFixture, actor, outsider, project, commit } from './support/projectionFixture';
import type { HubApiRuntime } from '../src/utils/networking-security/hubRuntime';
import { GET as readRoute } from '../src/routes/api/timelines/[design]/+server';
import { GET as compareRoute } from '../src/routes/api/timelines/[design]/compare/+server';
import { GET as playRoute } from '../src/routes/api/timelines/[design]/play/+server';

const chatScene = {
	kind: 'chat',
	title: 'Chat',
	host: 'Host',
	guest: 'Guest',
	steps: [{ state: 'ready', text: 'Hello', who: 'host', dur: 1 }],
	prompt: 'Next?',
	branches: ['Accept', 'Wait'].map((label) => ({
		label,
		outcome: label,
		steps: [{ state: 'reply', text: label, who: 'guest' }]
	}))
};
const videoScene = {
	kind: 'video',
	title: 'Lesson',
	host: 'Tutor',
	guest: 'Learner',
	steps: [
		{ state: 'watch', text: 'Intro', who: 'event', at: 2, dur: 2 },
		{ state: 'read', text: 'Pause', who: 'host', at: 4, dur: 2, hold: true, overlay: 'Card' }
	],
	prompt: 'Choose?',
	branches: ['One', 'Two', 'Three'].map((label, i) => ({
		label,
		outcome: 'Done ' + label,
		steps: [{ state: 'end', text: label, who: 'guest', at: 4 + i, dur: 1 }]
	}))
};
const staticPage = { id: 'home' };
const enc = (value: unknown, pretty = false) =>
	new TextEncoder().encode(pretty ? JSON.stringify(value, null, 2) : JSON.stringify(value));

async function createFixture() {
	const f = projectionFixture();
	const runtime: HubApiRuntime = {
		auth: { actor: async () => actor, handle: async () => null },
		connect: () => f
	};
	async function publish(pages: unknown[], parent: string | null, extra = {}) {
		const data = {
			version: 1,
			parent,
			design: { pages },
			plans: {},
			privateText: 'secret',
			...extra
		};
		const revision = await hubHash(JSON.stringify(data));
		const pretty = 'model' in extra;
		f.files.set(
			'output/prototypes/' + revision + '/prototype.json',
			enc({ ...data, revision }, pretty)
		);
		return revision;
	}
	const req = (version: string, action = '', extra = '', method = 'GET') =>
		timelines(
			runtime,
			new Request(
				`https://example.test/api/timelines/${version}${action}?projectId=${project.id}&commit=${commit}${extra}`,
				{ method }
			),
			version
		);
	const v1 = await publish([{ id: 'chat', timeline: [{ ...chatScene, title: 'Initial' }] }], null);
	const v2 = await publish(
		[
			staticPage,
			{ id: 'chat', timeline: [{ ...chatScene, title: 'Revised', prompt: 'Ready?' }] },
			{ id: 'lesson', timeline: [videoScene] }
		],
		v1,
		{ model: 'synthetic', planner: 'synthetic', changedPageIds: ['chat', 'lesson'] }
	);
	const v3 = await publish([staticPage, { id: 'lesson', timeline: [videoScene] }], v2);
	const v4 = await publish([staticPage, { id: 'lesson', timeline: [videoScene] }], v3, {
		plans: { lesson: { components: [] } }
	});
	return { f, runtime, publish, req, v1, v2, v3, v4 };
}

test('reads only declared timelines and preserves earlier versions', async () => {
	const { req, v1, v2 } = await createFixture();
	const res = await req(v2);
	expect(res.status).toBe(200);
	expect(res.headers.get('cache-control')).toBe('private, no-store');
	expect(res.headers.get('referrer-policy')).toBe('no-referrer');
	expect(res.headers.get('x-content-type-options')).toBe('nosniff');
	const body = await res.json();
	expect(body).toMatchObject({
		kind: 'temporal-design',
		playerVersion: '1.0.0',
		revision: v2,
		parent: v1,
		conversations: [
			{ id: 'chat-scene0', title: 'Revised' },
			{ id: 'lesson-scene0', title: 'Lesson' }
		]
	});
	expect(JSON.stringify(body)).not.toContain('secret');
	const oldBody = await (await req(v1)).json();
	expect(oldBody).toMatchObject({
		revision: v1,
		parent: null,
		conversations: [{ id: 'chat-scene0', title: 'Initial' }]
	});
});

test('compares added, changed, removed and unchanged scenes across versions', async () => {
	const { req, v1, v2, v3, v4 } = await createFixture();
	const cases = [
		[v1, null, ['chat-scene0'], [], []],
		[v2, v1, ['lesson-scene0'], [], ['chat-scene0']],
		[v3, v2, [], ['chat-scene0'], []],
		[v4, v3, [], [], []]
	] as const;
	for (const [revision, parent, added, removed, changed] of cases) {
		expect(await (await req(revision, '/compare')).json()).toEqual({
			revision,
			parent,
			added,
			removed,
			changed
		});
	}
});

test('plays choices, branches, video overlays, events and rewinding across versions', async () => {
	const { req, v1, v2 } = await createFixture();
	const chat = (v: string, extra: string) => req(v, '/play', '&conversation=chat-scene0' + extra);
	expect(await (await chat(v1, '')).json()).toMatchObject({ revision: v1, index: 0, start: 0 });
	expect(await (await chat(v1, '&time=8')).json()).toMatchObject({
		choice: { prompt: 'Next?' },
		ending: null
	});
	expect(await (await chat(v2, '&time=8')).json()).toMatchObject({
		choice: { prompt: 'Ready?' },
		ending: null
	});
	expect(await (await chat(v2, '&time=8&options=option1')).json()).toMatchObject({
		ending: 'Wait',
		choice: null
	});
	expect(await (await chat(v2, '&time=0&options=option0')).json()).toMatchObject({
		index: 0,
		ending: null,
		choice: null
	});
	expect((await chat(v2, '&time=8&options=option2')).status).toBe(400);
	const vid = (extra: string) => req(v2, '/play', '&conversation=lesson-scene0' + extra);
	expect(await (await vid('&time=0')).json()).toMatchObject({ index: 0, step: { text: 'Intro' } });
	expect(await (await vid('&time=2.5')).json()).toMatchObject({
		index: 1,
		step: { text: 'Pause', hold: true, overlays: ['Card'] }
	});
	expect(await (await vid('&time=8&options=option2')).json()).toMatchObject({
		ending: 'Done Three',
		choice: null
	});
	expect((await vid('&time=8&options=option3')).status).toBe(400);
	expect((await req(v2, '/play', '&conversation=missing')).status).toBe(404);
});

test('rejects invalid requests, unauthorized actors and missing or tampered parents', async () => {
	const { req, f, runtime, v1, v2 } = await createFixture();
	const bad = [
		[v2, '', '', 'POST', 405],
		[v2, '', '&commit=' + commit, 'GET', 400],
		[v2, '', '&extra=1', 'GET', 400],
		[v2, '/other', '', 'GET', 400],
		[v2, '/play', '&conversation=chat-scene0&time=1.2345', 'GET', 400],
		[v2, '/play', '&conversation=chat-scene0&time=8&options=option4', 'GET', 400],
		['A'.repeat(64), '', '', 'GET', 400],
		['d'.repeat(64), '', '', 'GET', 404]
	] as const;
	for (const [v, action, extra, method, status] of bad)
		expect((await req(v, action, extra, method)).status).toBe(status);
	runtime.auth.actor = async () => outsider;
	const loaded = f.projection.load;
	f.projection.load = () => Promise.reject(new Error('read before the project was opened'));
	for (const attempt of [1, 2]) expect((await req(v2)).status, `attempt ${attempt}`).toBe(403);
	f.projection.load = loaded;
	runtime.auth.actor = async () => ({ ...actor, id: ' ' });
	expect((await req(v2)).status).toBe(401);
	runtime.auth.actor = async () => null;
	expect((await req(v2)).status).toBe(401);
	runtime.auth.actor = async () => actor;
	f.files.delete('output/prototypes/' + v1 + '/prototype.json');
	expect((await req(v2, '/compare')).status).toBe(404);
	f.files.set('output/prototypes/' + v1 + '/prototype.json', enc({ revision: v1, version: 1 }));
	expect((await req(v2, '/compare')).status).toBe(409);
});

test('rejects corrupt, oversized, unsupported and invalid prototype payloads', async () => {
	const { req, f, publish, v2 } = await createFixture();
	const vBadFormat = await publish([staticPage], null, { version: 2 });
	const vBadScene = await publish([{ id: 'a', timeline: [{ ...chatScene, branches: [] }] }], null);
	const vDupPage = await publish([staticPage, staticPage], null);
	expect((await req(vBadFormat)).status).toBe(409);
	expect((await req(vBadScene)).status).toBe(409);
	expect((await req(vDupPage)).status).toBe(409);
	const raw = (text: string) => new TextEncoder().encode(text);
	f.files.set('output/prototypes/' + v2 + '/prototype.json', raw('not-json'));
	expect((await req(v2)).status).toBe(409);
	f.files.set('output/prototypes/' + v2 + '/prototype.json', raw('x'.repeat(2_000_001)));
	expect((await req(v2)).status).toBe(409);
});

test('route handlers require a session and forbid caching', async () => {
	const event = (suffix: string) => ({
		request: new Request(`https://example.test/api/timelines/${'a'.repeat(64)}${suffix}`),
		params: { design: 'a'.repeat(64) }
	});
	for (const [handler, suffix] of [
		[readRoute, ''],
		[compareRoute, '/compare'],
		[playRoute, '/play']
	] as const) {
		const res = await handler(event(suffix));
		expect(res.status).toBe(401);
		expect(res.headers.get('cache-control')).toBe('private, no-store');
	}
});
