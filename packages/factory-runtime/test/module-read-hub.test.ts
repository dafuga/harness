import { describe, expect, it } from 'vitest';
import { readHub } from '../src/workflows/factory-line/modules/readHub';

function sender(reply: () => Response | Promise<Response>) {
	const calls: [string, RequestInit][] = [];
	const send = async (input: string, init: RequestInit) => {
		calls.push([input, init]);
		return reply();
	};
	return { calls, send };
}
const base = { method: 'GET', credentials: 'same-origin', redirect: 'error' };

describe('read-hub', () => {
	it('returns the parsed body and sends the fixed request', async () => {
		const { calls, send } = sender(() => Response.json({ n: 1 }));
		await expect(readHub({ cache: 'default' })('/api/x?a=1', { send })).resolves.toEqual({
			ok: true,
			data: { n: 1 }
		});
		expect(calls).toStrictEqual([['/api/x?a=1', base]]);
	});
	it('adds no-store and a given signal', async () => {
		const { calls, send } = sender(() => Response.json([]));
		const signal = new AbortController().signal;
		await readHub({ cache: 'no-store' })('/api/x', { send, signal });
		expect(calls[0][1]).toStrictEqual({ ...base, cache: 'no-store', signal });
	});
	it.each([401, 404, 503])('keeps the status and reply of a %i refusal', async (status) => {
		const { send } = sender(() => Response.json({ error: 'E' }, { status }));
		const result = await readHub({ cache: 'default' })('/api/x', { send });
		expect(result).toMatchObject({ ok: false, status });
		if (!result.ok) await expect(result.response.json()).resolves.toEqual({ error: 'E' });
	});
	it('throws a failed send or redirect unchanged', async () => {
		const failure = new TypeError('redirect refused');
		const { send } = sender(() => Promise.reject(failure));
		await expect(readHub({ cache: 'default' })('/api/x', { send })).rejects.toBe(failure);
	});
	it('throws a body that is not JSON', async () => {
		const { send } = sender(() => new Response('<html>'));
		await expect(readHub({ cache: 'default' })('/api/x', { send })).rejects.toThrow(SyntaxError);
	});
	it.each([
		'//evil.test/x',
		'/\\evil.test',
		'https://evil.test/x',
		'api/x',
		'',
		'/\t/evil.test',
		'/api/x\\y',
		'/api/x\n',
		'/api/\u0000'
	])('refuses %j without sending', async (address) => {
		const { calls, send } = sender(() => Response.json({}));
		await expect(readHub({ cache: 'default' })(address, { send })).rejects.toThrow(
			'Not a Hub address'
		);
		expect(calls).toEqual([]);
	});
	it.each([{}, { cache: 'reload' }, { cache: 'default', redirect: 'follow' }])(
		'refuses the settings %j',
		(settings) => {
			expect(() => readHub(settings as never)).toThrow('Invalid read-hub settings');
		}
	);
});
