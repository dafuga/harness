import { describe, expect, it } from 'vitest';
import { sendCommand } from '../src/workflows/factory-line/modules/sendCommand';

const command = sendCommand({ rejected: [403, 409] });

describe('send-command', () => {
	it('classifies one reply and never sends twice', async () => {
		for (const [response, expected] of [
			[Response.json({ ok: 1 }), { kind: 'reply', data: { ok: 1 } }],
			[new Response('no', { status: 409 }), { kind: 'rejected', status: 409 }],
			[new Response('no', { status: 500 }), { kind: 'lost' }],
			[new Response('{', { status: 200 }), { kind: 'lost' }]
		] as const) {
			let sends = 0;
			const result = await command(async () => {
				sends += 1;
				return response;
			});
			expect(result).toEqual(expected);
			expect(sends).toBe(1);
		}
	});
	it('reports a thrown send as lost', async () => {
		const result = await command(async () => {
			throw new Error('timeout');
		});
		expect(result).toEqual({ kind: 'lost' });
	});
	it('refuses bad settings', () => {
		expect(() => sendCommand({ rejected: [200] })).toThrow('Invalid send-command settings');
	});
});

it('passes on an accepted status that is not 200, and names it', async () => {
	const send = sendCommand({ rejected: [], accepted: [200, 202] });
	const data = { status: 'pending' };
	expect(await send(async () => Response.json(data, { status: 202 }))).toEqual({
		kind: 'reply',
		data,
		status: 202
	});
	expect(await send(async () => Response.json(data))).toEqual({ kind: 'reply', data });
});
