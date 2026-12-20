import { expect, test } from 'vitest';
import { timelines } from '../src/lib/factories/TimelinesServerFactory';
import { hubHash } from '../src/utils/development-tooling/hubJson';
import { projectionFixture, actor, outsider, project, commit } from './support/projectionFixture';
import type { HubApiRuntime } from '../src/utils/networking-security/hubRuntime';

const scene = {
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

async function fixture() {
	const f = projectionFixture();
	const runtime: HubApiRuntime = {
		auth: { actor: async () => actor, handle: async () => null },
		connect: () => f
	};
	async function publish(title: string, parent: string | null) {
		const data = {
			version: 1,
			parent,
			design: { pages: [{ id: 'chat', timeline: [{ ...scene, title }] }] },
			plans: {},
			privateText: 'do not return'
		};
		const revision = await hubHash(JSON.stringify(data));
		f.files.set(
			'output/prototypes/' + revision + '/prototype.json',
			new TextEncoder().encode(JSON.stringify({ ...data, revision }))
		);
		return revision;
	}
	const before = await publish('Initial', null);
	const id = await publish('New', before);
	const get = (path = '', extra = '') =>
		timelines(
			runtime,
			new Request(
				'https://example.test/api/timelines/' +
					id +
					path +
					'?projectId=' +
					project.id +
					'&commit=' +
					commit +
					extra
			),
			id
		);
	return { f, id, before, runtime, get };
}

test('reads only declared timelines from the authorized revision and compares its parent', async () => {
	const { get, id, before } = await fixture();
	const res = await get();
	expect(res.status).toBe(200);
	expect(res.headers.get('cache-control')).toBe('no-store');
	const data = await res.json();
	expect(data).toMatchObject({
		revision: id,
		conversations: [{ id: 'chat-scene0', title: 'New' }]
	});
	expect(JSON.stringify(data)).not.toContain('do not return');
	expect(await (await get('/compare')).json()).toEqual({
		revision: id,
		parent: before,
		added: [],
		removed: [],
		changed: ['chat-scene0']
	});
});

test('stops for a choice until a valid path is given', async () => {
	const { get } = await fixture();
	const play = (options: string) => get('/play', '&conversation=chat-scene0&time=8' + options);
	expect(await (await play('')).json()).toMatchObject({
		choice: { prompt: 'Next?' },
		ending: null
	});
	expect(await (await play('&options=option1')).json()).toMatchObject({
		ending: 'Wait',
		choice: null
	});
	expect((await play('&options=option2')).ok).toBe(false);
	expect((await play('&time=0')).ok).toBe(false);
});

test('rejects changed files, unrelated users, ambiguous scope and missing sessions', async () => {
	const { get, f, id, runtime } = await fixture();
	expect((await get('', '&commit=' + commit)).ok).toBe(false);
	runtime.auth.actor = async () => outsider;
	expect((await get()).ok).toBe(false);
	runtime.auth.actor = async () => null;
	expect((await get()).status).toBe(401);
	runtime.auth.actor = async () => actor;
	f.files.set(
		'output/prototypes/' + id + '/prototype.json',
		new TextEncoder().encode(
			JSON.stringify({
				revision: id,
				version: 1,
				parent: null,
				design: { pages: [{ id: 'other' }] }
			})
		)
	);
	expect((await get()).ok).toBe(false);
});
