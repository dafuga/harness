import { describe, expect, it } from 'vitest';
import { respond } from '../src/workflows/factory-line/modules/respond';

const replies = respond({ refusals: { denied: [404, 'not-found'] } });
const read = async (response: Response) => [
	response.status,
	await response.json(),
	response.headers.get('cache-control'),
	response.headers.get('x-content-type-options')
];

describe('respond', () => {
	it('answers private JSON', async () => {
		expect(await read(replies.json({ a: 1 }))).toEqual([
			200,
			{ a: 1 },
			'private, no-store',
			'nosniff'
		]);
		expect(await read(replies.refuse('denied', { more: 2 }))).toEqual([
			404,
			{ error: 'not-found', more: 2 },
			'private, no-store',
			'nosniff'
		]);
	});
	it('throws on an unknown refusal', () => {
		expect(() => replies.refuse('other' as never)).toThrow('Unknown refusal');
	});
	it('refuses bad settings', () => {
		expect(() => respond({ refusals: { ok: [200, 'ok'] } })).toThrow('Invalid respond settings');
	});
});
