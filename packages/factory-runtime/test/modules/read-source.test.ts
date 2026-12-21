import { describe, expect, it } from 'vitest';
import { hubSource } from '../../src/modules/hubSource';
import { readSource } from '../../src/modules/readSource';

const unavailable = (status: number) => new Error(`unavailable ${status}`);
const id = readSource({
	parse: (body) => {
		if (!body || typeof body !== 'object' || !('id' in body)) throw new Error('bad shape');
		return body;
	}
});

describe('read-source', () => {
	it('returns the checked value from an adapter', async () => {
		expect(await id(async () => ({ id: 'a' }))).toEqual({ id: 'a' });
	});
	it('passes adapter and shape errors on', async () => {
		await expect(id(async () => ({}))).rejects.toThrow('bad shape');
		await expect(
			id(async () => {
				throw new Error('store down');
			})
		).rejects.toThrow('store down');
	});
	it('refuses missing settings', () => {
		expect(() => readSource({} as never)).toThrow('Invalid read-source settings');
	});
	it('Hub adapter sends a same-origin GET that refuses redirects', async () => {
		const seen: [string, RequestInit][] = [];
		const send = async (path: string, init: RequestInit) => {
			seen.push([path, init]);
			return Response.json({ id: 'a' });
		};
		expect(await id(hubSource('/api/x', { unavailable, send }))).toEqual({ id: 'a' });
		expect(seen).toEqual([
			['/api/x', { method: 'GET', credentials: 'same-origin', redirect: 'error' }]
		]);
	});
	it('Hub adapter throws the caller error and never leaves the Hub', async () => {
		const failed = async () => new Response('', { status: 503 });
		await expect(id(hubSource('/api/x', { unavailable, send: failed }))).rejects.toThrow(
			'unavailable 503'
		);
		let sent = 0;
		const send = async () => {
			sent += 1;
			return Response.json({ id: 'a' });
		};
		const away = hubSource('https://example.com/api/x', { unavailable, send });
		await expect(id(away)).rejects.toThrow('/api/');
		expect(sent).toBe(0);
	});
});
