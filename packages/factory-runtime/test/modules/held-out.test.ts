import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { checkAccess } from '../../src/modules/checkAccess';
import { confirmReceipt } from '../../src/modules/confirmReceipt';
import { hubSource } from '../../src/modules/hubSource';
import { readSource } from '../../src/modules/readSource';
import { reserveLimit } from '../../src/modules/reserveLimit';
import { respond } from '../../src/modules/respond';
import { sendCommand } from '../../src/modules/sendCommand';
import { validateInput } from '../../src/modules/validateInput';

const ada = { actor: { id: 'u-ada' }, kind: 'browser' };
const phone = { actor: { id: 'u-ada' }, kind: 'native', resource: 'projects' };
const no = (reason: string) => ({ allowed: false, reason });
const yes = { allowed: true, actorId: 'u-ada' };

describe('checkAccess', () => {
	const scoped = checkAccess({
		who: 'owner',
		allow: [{ kind: 'browser' }, { kind: 'native', resource: 'projects' }]
	});
	it('owner: browser any scope, native needs projects', () => {
		expect(scoped(ada, 'u-ada')).toEqual(yes);
		expect(scoped({ ...ada, resource: 'mail' }, 'u-ada')).toEqual(yes);
		expect(scoped(phone, 'u-ada')).toEqual(yes);
		expect(scoped({ ...phone, resource: undefined }, 'u-ada')).toEqual(no('wrong-scope'));
		expect(scoped({ ...phone, kind: 'cli' }, 'u-ada')).toEqual(no('wrong-scope'));
	});
	it('owner: refusals', () => {
		expect(scoped(ada, undefined)).toEqual(no('not-configured'));
		expect(scoped(ada, '   ')).toEqual(no('not-configured'));
		expect(scoped(undefined, 'u-ada')).toEqual(no('no-session'));
		expect(scoped(ada, 'u-bob')).toEqual(no('not-owner'));
	});
	it('owner: any kind with projects', () => {
		const any = checkAccess({ who: 'owner', allow: [{ resource: 'projects' }] });
		expect(any({ ...phone, kind: 'cli' }, 'u-ada')).toEqual(yes);
		expect(any(ada, 'u-ada')).toEqual(no('wrong-scope'));
	});
	it('signed-in: browser with projects', () => {
		const signed = checkAccess({
			who: 'signed-in',
			allow: [{ kind: 'browser', resource: 'projects' }]
		});
		expect(signed({ ...ada, resource: 'projects' }, undefined)).toEqual(yes);
		expect(signed(phone, undefined)).toEqual(no('wrong-scope'));
		expect(signed(ada, undefined)).toEqual(no('wrong-scope'));
		expect(signed(undefined, undefined)).toEqual(no('no-session'));
		expect(signed({ ...ada, actor: { id: '  ' } }, undefined)).toEqual(no('not-owner'));
	});
});

describe('validateInput', () => {
	const check = validateInput({ schema: z.strictObject({ note: z.string().min(2) }) });
	it('accepts valid input and refuses the rest', () => {
		expect(check.value({ note: 'ok' })).toEqual({ note: 'ok' });
		for (const bad of [{ note: 'x' }, { note: 'ok', extra: 1 }, null, 'ok', undefined])
			expect(check.value(bad)).toBeUndefined();
	});
});

describe('reserveLimit', () => {
	const limit = reserveLimit({ defaultLimit: 300, maxLimit: 3600, maxPerUse: 120 });
	it('holds only an allowed, covered amount', () => {
		expect(limit.held({ allowed: true, used: 90 }, 90, 3600)).toBe(true);
		expect(limit.held({ allowed: true, used: 200 }, 45, 3600)).toBe(true);
		expect(limit.held({ allowed: false, used: 200 }, 45, 3600)).toBe(false);
		expect(limit.held({ allowed: true, used: 44 }, 45, 3600)).toBe(false);
		expect(limit.held({ allowed: true, used: 3601 }, 45, 3600)).toBe(false);
	});
	it('settles', () => {
		for (const bad of [undefined, 0, -3, NaN, Infinity])
			expect(limit.settle(60, bad)).toEqual({ kind: 'unknown-amount' });
		expect(limit.settle(120, 121)).toEqual({ kind: 'over-use' });
		expect(limit.settle(60, 60.2)).toEqual({ kind: 'over-hold' });
		expect(limit.settle(60, 17.3)).toEqual({ kind: 'settle', spent: 18, unused: 42 });
		expect(limit.settle(120, 120)).toEqual({ kind: 'settle', spent: 120, unused: 0 });
	});
});

describe('sendCommand', () => {
	const command = sendCommand({ rejected: [400, 403, 404, 409, 413] });
	const run = async (response: () => Promise<Response>) => {
		const send = vi.fn(response);
		const reply = await command(send);
		expect(send).toHaveBeenCalledTimes(1);
		return reply;
	};
	it('classifies replies, sending once', async () => {
		expect(await run(async () => Response.json({ id: 7 }))).toEqual({
			kind: 'reply',
			data: { id: 7 }
		});
		for (const status of [400, 403, 404, 409, 413])
			expect(await run(async () => new Response('', { status }))).toEqual({
				kind: 'rejected',
				status
			});
		for (const status of [401, 429, 500])
			expect(await run(async () => Response.json({}, { status }))).toEqual({ kind: 'lost' });
		expect(await run(async () => new Response('<html>'))).toEqual({ kind: 'lost' });
		expect(await run(async () => Promise.reject(new Error('down')))).toEqual({ kind: 'lost' });
	});
});

describe('confirmReceipt', () => {
	const confirm = confirmReceipt({ outcomes: ['paid', 'refunded'] });
	const rules = {
		parse: (value: unknown) => (typeof value === 'string' ? value : undefined),
		match: (receipt: string) => (receipt === 'p' ? ('paid' as const) : undefined)
	};
	it('confirms only a listed outcome', () => {
		expect(confirm('p', rules)).toEqual({ confirmed: true, outcome: 'paid', receipt: 'p' });
		expect(confirm('q', rules)).toEqual({ confirmed: false });
		expect(confirm(undefined, rules)).toEqual({ confirmed: false });
		expect(confirm(12, rules)).toEqual({ confirmed: false });
		const lost = { ...rules, match: () => 'lost' as 'paid' };
		expect(confirm('p', lost)).toEqual({ confirmed: false });
		const fail = () => {
			throw new Error('bad');
		};
		expect(confirm('p', { ...rules, parse: fail })).toEqual({ confirmed: false });
		expect(confirm('p', { ...rules, match: fail })).toEqual({ confirmed: false });
	});
});

describe('respond', () => {
	const replies = respond({ refusals: { busy: [409, 'still-running'] } });
	const headers = (response: Response) => {
		expect(response.headers.get('cache-control')).toBe('private, no-store');
		expect(response.headers.get('x-content-type-options')).toBe('nosniff');
	};
	it('refuses with status, word and details; unknown throws', async () => {
		const refused = replies.refuse('busy', { retry: 5 });
		expect(refused.status).toBe(409);
		expect(await refused.json()).toEqual({ error: 'still-running', retry: 5 });
		headers(refused);
		expect(() => replies.refuse('nope' as 'busy')).toThrow();
	});
	it('replies privately', async () => {
		const ok = replies.json({ n: 3 });
		expect(ok.status).toBe(200);
		expect(await ok.json()).toEqual({ n: 3 });
		headers(ok);
	});
});

describe('readSource and hubSource', () => {
	const read = readSource({
		parse: (body: unknown) => z.strictObject({ n: z.number() }).parse(body)
	});
	const unavailable = (status: number) => new Error(`hub ${status}`);
	it('checks the adapter value and passes errors through', async () => {
		await expect(read(async () => ({ n: 4 }))).resolves.toEqual({ n: 4 });
		await expect(read(async () => ({ n: '4' }))).rejects.toThrow(z.ZodError);
		const boom = new Error('boom');
		await expect(read(async () => Promise.reject(boom))).rejects.toBe(boom);
	});
	it('GETs an /api/ path without following redirects', async () => {
		const send = vi.fn(async (_path: string, _init: RequestInit) => Response.json({ n: 9 }));
		await expect(read(hubSource('/api/things?a=1', { unavailable, send }))).resolves.toEqual({
			n: 9
		});
		expect(send).toHaveBeenCalledTimes(1);
		expect(send.mock.calls[0][0]).toBe('/api/things?a=1');
		expect(send.mock.calls[0][1].redirect).toBe('error');
		expect(send.mock.calls[0][1].method ?? 'GET').toBe('GET');
	});
	it('uses the caller error and refuses other paths', async () => {
		const down = async () => new Response('', { status: 503 });
		await expect(read(hubSource('/api/x', { unavailable, send: down }))).rejects.toThrow('hub 503');
		const send = vi.fn(async () => Response.json({ n: 1 }));
		for (const path of ['https://evil.test/api/x', '//evil.test/api/x', '/admin', 'api/x'])
			await expect((async () => read(hubSource(path, { unavailable, send })))()).rejects.toThrow();
		expect(send).not.toHaveBeenCalled();
	});
});
