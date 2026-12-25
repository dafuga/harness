import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { PrivateBrowserSession } from '../../src/components/projects-sessions/hub-home/PrivateBrowserSession';
import type { PrivateBrowserViewerView } from '../../src/components/projects-sessions/hub-home/PrivateBrowserViewer.types';
import type { RemoteBrowserStatus, RemoteBrowserView } from '../../../remote/src/index';

const id = '0f0e0d0c-1111-4222-8333-444455556666';
const target = { hostId: 'host', sessionId: 'session' };
const watching: RemoteBrowserStatus = {
	state: 'watching',
	address: 'site.example/'
};
const controlling: RemoteBrowserStatus = {
	...watching,
	state: 'controlling',
	lease: { id, endsInMs: 300_000, extendable: false }
};

/** A computer that answers what the test tells it to, and remembers what it was asked. */
function computer() {
	const asked: [string, Record<string, unknown>][] = [];
	const views: PrivateBrowserViewerView[] = [];
	const state = {
		status: watching,
		sequence: 0,
		page: 'one',
		fail: '',
		refuse: false,
		lost: () => undefined as void
	};
	const close = vi.fn();
	const view = (): RemoteBrowserView => ({
		status: state.status,
		frame:
			state.status.address === ''
				? null
				: {
						page: state.page,
						sequence: ++state.sequence,
						width: 1280,
						height: 800,
						data: `p${state.sequence}`
					}
	});
	const request = vi.fn(async (method: string, input: Record<string, unknown>) => {
		if (method !== 'browserFrame') asked.push([method, input]);
		if (method === state.fail) throw new Error('refused');
		if (method === 'browserFrame') await new Promise((next) => setTimeout(next, 100));
		if (input.action === 'take') state.status = controlling;
		if (input.action === 'handBack') state.status = { ...watching, state: 'checking' };
		if (input.action === 'extend') await new Promise((next) => setTimeout(next, 100));
		if (method === 'browserInput') return { accepted: !state.refuse };
		return method === 'browserFrame' ? view() : state.status;
	});
	const session = new PrivateBrowserSession(
		target,
		async (_target, hooks) => {
			state.lost = hooks.lost;
			return { request, close };
		},
		(next) => views.push(next)
	);
	return { asked, views, state, session, close, last: () => views.at(-1)! };
}
const pass = (ms = 250) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

test('nothing is sent while watching, and input goes out in order while in control', async () => {
	const { asked, session, last } = computer();
	void session.open();
	await pass();
	expect(last()).toMatchObject({ state: 'watching', frame: { width: 1280 } });
	session.send({ type: 'tap', x: 0.5, y: 0.5 });
	expect(asked).toEqual([]);
	await session.take({ width: 390, height: 500 });
	expect(last().state).toBe('controlling');
	session.send({ type: 'tap', x: 0.5, y: 0.5 });
	session.send({ type: 'text', text: 'a' });
	session.send({ type: 'text', text: 'b' });
	await pass();
	expect(asked.slice(1)).toEqual([
		[
			'browserInput',
			{ lease: id, sequence: 1, page: 'one', events: [{ type: 'tap', x: 0.5, y: 0.5 }] }
		],
		[
			'browserInput',
			{ lease: id, sequence: 2, page: 'one', events: [{ type: 'text', text: 'ab' }] }
		]
	]);
	session.close();
});

test('refused input is dropped and never sent again', async () => {
	const { asked, session, state, last } = computer();
	void session.open();
	await pass();
	await session.take({ width: 390, height: 500 });
	state.fail = 'browserInput';
	session.send({ type: 'text', text: 'once' });
	session.send({ type: 'key', key: 'Enter' });
	await vi.advanceTimersByTimeAsync(0);
	state.fail = '';
	expect(last().failed).toBe(true);
	await pass(1000);
	expect(asked.filter(([method]) => method === 'browserInput')).toHaveLength(1);
	session.close();
});

test('a dropped connection clears the page and says the agent is stopped', async () => {
	const { asked, session, state, last } = computer();
	void session.open();
	await pass();
	await session.take({ width: 390, height: 500 });
	state.lost();
	expect(last()).toEqual({ state: 'offline', lost: true });
	const sent = asked.length;
	session.send({ type: 'text', text: 'late' });
	await pass(1000);
	expect(asked).toHaveLength(sent);
	expect(last().state).toBe('offline');
});

test('hand back hides the page, and leaving gives control back before closing', async () => {
	const back = computer();
	void back.session.open();
	await pass();
	await back.session.take({ width: 390, height: 500 });
	await back.session.handBack();
	expect(back.last().state).toBe('checking');
	expect(back.last().frame).toBeUndefined();
	back.session.close();

	const left = computer();
	void left.session.open();
	await pass();
	await left.session.take({ width: 390, height: 500 });
	left.session.close();
	expect(left.close).not.toHaveBeenCalled();
	await pass();
	expect(left.asked.at(-1)).toEqual(['browserControl', { action: 'handBack', lease: id }]);
	expect(left.close).toHaveBeenCalledOnce();
	const { length } = left.views;
	await pass(1000);
	expect(left.views).toHaveLength(length);
});

test('what was typed goes out before control is given back, and once only', async () => {
	const { asked, session, last } = computer();
	void session.open();
	await pass();
	await session.take({ width: 390, height: 500 });
	session.send({ type: 'text', text: 'a' });
	session.send({ type: 'text', text: 'b' });
	void session.handBack();
	void session.handBack();
	session.send({ type: 'text', text: 'late' });
	await pass();
	const sent = asked.slice(1).map(([method, input]) => [method, input.events ?? input.action]);
	expect(sent).toEqual([
		['browserInput', [{ type: 'text', text: 'a' }]],
		['browserInput', [{ type: 'text', text: 'b' }]],
		['browserControl', 'handBack']
	]);
	expect(last()).toMatchObject({ state: 'checking', ranOut: false });
	session.close();
});

test('what was meant for one page is never typed into the next one', async () => {
	const { asked, session, state } = computer();
	void session.open();
	await pass();
	await session.take({ width: 390, height: 500 });
	state.refuse = true;
	session.send({ type: 'key', key: 'Enter' });
	session.send({ type: 'text', text: 'secret' });
	await vi.advanceTimersByTimeAsync(0);
	expect(asked.filter(([method]) => method === 'browserInput')).toHaveLength(1);
	session.close();
});

test('time that ran out is said, and a page left by another person is not kept', async () => {
	const { session, state, last } = computer();
	void session.open();
	await pass();
	await session.take({ width: 390, height: 500 });
	state.status = { ...watching, state: 'checking' };
	await pass();
	expect(last()).toMatchObject({ state: 'checking', ranOut: true });
	state.status = { state: 'held', address: '', held: 'start' };
	await session.extend();
	await pass();
	expect(last()).toMatchObject({ state: 'held', ranOut: false });
	session.close();
});

test('a new device shows its code, and the page only after that', async () => {
	const views: PrivateBrowserViewerView[] = [];
	const request = async () => ({ status: watching, frame: null });
	const session = new PrivateBrowserSession(
		target,
		async (_target, { code }) => {
			code('482913');
			await new Promise((next) => setTimeout(next, 1000));
			code(undefined);
			return { request, close: () => undefined };
		},
		(view) => views.push(view)
	);
	void session.open();
	await pass(500);
	expect(views.at(-1)).toMatchObject({ state: 'approval', code: '482913' });
	await pass(1000);
	expect(views.at(-1)).toMatchObject({ state: 'watching' });
	expect(views.at(-1)!.code).toBeUndefined();
	session.close();
});
