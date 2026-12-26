import { Duplex } from 'node:stream';
import { setImmediate } from 'node:timers';
import { afterEach, expect, test, vi } from 'vitest';
import { LightBrowserViewAdapter } from '../../../src/adapters/execution-runtimes/LightBrowserViewAdapter';
import type { Question } from './light-browser-view.test.types';
const page = '0123456789abcdef';
const picture = { page, sequence: 5, width: 390, height: 700, data: 'c3ludGhldGlj' };

afterEach(() => vi.useRealTimers());

/** A driver that answers with what `answer` returns: raw text, or nothing at all. */
function driver(answer: (question: Question) => string | undefined) {
	const asked: Question[] = [];
	const streams: Duplex[] = [];
	const view = new LightBrowserViewAdapter({
		timeoutMs: 1_000,
		connect: () => {
			const stream = new Duplex({
				read: () => undefined,
				write(chunk, _encoding, done) {
					const question = JSON.parse(String(chunk)) as Question;
					asked.push(question);
					const text = answer(question);
					if (text !== undefined) setImmediate(() => this.push(text));
					done();
				}
			});
			streams.push(stream);
			return stream;
		}
	});
	return { view, asked, streams };
}
const line = (value: unknown) => JSON.stringify(value) + '\n';

test('every request is one of the listed ones, and one connection is used again', async () => {
	const field = { secret: true, top: 0.1, bottom: 0.2 };
	const replies: Record<string, unknown> = {
		frame: picture,
		status: { address: 'shop.example/pay', failed: false, field },
		size: null,
		input: null
	};
	const { view, asked, streams } = driver(({ ask }) => line({ ok: replies[ask] }));
	expect(await view.frame(4)).toEqual(picture);
	expect(await view.status()).toEqual({ address: 'shop.example/pay', field });
	await view.size({ width: 390, height: 700 });
	expect(await view.input(page, { type: 'text', text: 'synthetic' })).toBe(true);
	expect(asked).toEqual([
		{ ask: 'frame', after: 4 },
		{ ask: 'status' },
		{ ask: 'size', width: 390, height: 700 },
		{ ask: 'input', page, events: [{ type: 'text', text: 'synthetic' }] }
	]);
	expect(streams).toHaveLength(1);
	view.close();
	expect(streams[0].destroyed).toBe(true);
	replies.status = { address: '', failed: true, field: null };
	replies.frame = null;
	expect(await view.status()).toEqual({ address: '', failed: true });
	expect(await view.frame(5)).toBeNull();
});

test('input for a page that is gone is not accepted, and a refusal is an error', async () => {
	let error = 'page-changed';
	const { view } = driver(() => line({ error }));
	expect(await view.input(page, { type: 'key', key: 'Enter' })).toBe(false);
	error = 'refused';
	await expect(view.input(page, { type: 'key', key: 'Enter' })).rejects.toThrow('refused');
	await expect(view.size({ width: 1, height: 1 })).rejects.toThrow('refused');
});

test('typing does not wait for a viewer that waits for a picture', async () => {
	const { view, streams } = driver(({ ask }) => (ask === 'frame' ? undefined : line({ ok: null })));
	const waiting = view.frame(0).catch(() => 'ended');
	expect(await view.input(page, { type: 'text', text: 'a' })).toBe(true);
	expect(streams).toHaveLength(2);
	view.close();
	expect(await waiting).toBe('ended');
});

test.each([
	['not json', 'nonsense\n'],
	['two answers', line({ ok: null }) + line({ ok: null })],
	['an endless answer', 'x'.repeat(300_001)],
	['no answer in time', undefined],
	['another shape', line({ ok: { ...picture, cookie: 'x' } })],
	['a page name that is none', line({ ok: { ...picture, page: '../..' } })]
])('%s gives no picture and is never taken for a later answer', async (_name, text) => {
	let broken = true;
	const { view } = driver(() => (broken ? text : line({ ok: picture })));
	await expect(view.frame(0)).rejects.toThrow();
	broken = false;
	expect(await view.frame(0)).toEqual(picture);
});

test('waiting requests are limited, so viewers cannot fill the container with processes', async () => {
	const { view, streams } = driver(() => undefined);
	const all = Array.from({ length: 12 }, () => view.frame(0).then(null, (e: Error) => e.message));
	await expect(view.frame(0)).rejects.toThrow('Too many browser requests.');
	expect(streams).toHaveLength(8);
	view.close();
	await Promise.all(all);
});
