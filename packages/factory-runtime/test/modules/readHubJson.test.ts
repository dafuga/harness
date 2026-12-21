// @harness-uid u_753pr2b3an
import { describe, expect, it } from 'vitest';
import { readHubJson } from '../../src/modules/readHubJson';

const unavailable = (status: number) => new Error(`unavailable ${status}`);
const parse = (body: unknown) => {
	if (!body || typeof body !== 'object' || !('id' in body)) throw new Error('bad shape');
	return body;
};

describe('readHubJson', () => {
	it('sends a same-origin GET that refuses redirects and returns the checked reply', async () => {
		const seen: [string, RequestInit][] = [];
		const send = async (path: string, init: RequestInit) => {
			seen.push([path, init]);
			return Response.json({ id: 'a' });
		};
		expect(await readHubJson('/api/x', { parse, unavailable, send })).toEqual({ id: 'a' });
		expect(seen).toEqual([
			['/api/x', { method: 'GET', credentials: 'same-origin', redirect: 'error' }]
		]);
	});
	it('throws the caller error for a failed reply and for a wrong shape', async () => {
		const failed = async () => new Response('', { status: 503 });
		const wrong = async () => Response.json({});
		await expect(readHubJson('/api/x', { parse, unavailable, send: failed })).rejects.toThrow(
			'unavailable 503'
		);
		await expect(readHubJson('/api/x', { parse, unavailable, send: wrong })).rejects.toThrow(
			'bad shape'
		);
	});
	it('refuses a path outside the Hub API without sending', async () => {
		let sent = 0;
		const send = async () => {
			sent += 1;
			return Response.json({ id: 'a' });
		};
		await expect(
			readHubJson('https://example.com/api/x', { parse, unavailable, send })
		).rejects.toThrow('/api/');
		expect(sent).toBe(0);
	});
});
