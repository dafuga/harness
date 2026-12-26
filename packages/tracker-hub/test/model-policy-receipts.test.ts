import { afterAll, beforeAll, expect, it } from 'vitest';
import { TrackerSyncAuthService } from '../../../src/services/networking-security/TrackerSyncAuthService';
import type { ModelStatusRecord } from '../src/lib/projects-sessions/model-status';
import { fixture, noon } from './support/jobWorker';

const receiptPath = '/sync/model-status/receipt';
const accepted = { ok: true, report_only: true, would_accept: true };
const refused = { ...accepted, would_accept: false };
let worker: Awaited<ReturnType<typeof fixture>>;

beforeAll(async () => {
	worker = await fixture();
	await worker.enable('model-status');
});
afterAll(() => worker.mf.dispose());

function send(
	receipt: unknown,
	by: { node?: string; secret?: string; at?: number; sent?: string; unsigned?: boolean } = {}
) {
	const { node = 'other', secret = 'mock-scoped-other', at = noon } = by;
	const body = typeof receipt === 'string' ? receipt : JSON.stringify(receipt);
	const request = { method: 'POST', pathAndQuery: receiptPath, body };
	const authorization = new TrackerSyncAuthService(secret).authorizationHeader(request, at);
	return worker.mf.dispatchFetch('http://localhost' + receiptPath, {
		method: 'POST',
		body: by.sent ?? body,
		headers: { 'x-tracker-node': node, ...(by.unsigned ? {} : { authorization }) }
	});
}

async function publish(operation: string, set_at: number) {
	const reply = await worker.call('/sync/model-status', {
		table: { defaultAstra: true },
		routing: { taskRoutes: { simple: ['haiku:low'] } },
		set_at,
		operation
	});
	expect(reply.status).toBe(200);
}

async function pulledTable() {
	const reply = await worker.call('/sync/pull?since=0');
	return ((await reply.json()) as { due_policy: { task_table: ModelStatusRecord } }).due_policy
		.task_table;
}

async function receipts() {
	const status = await worker.call('/sync/model-status');
	return ((await status.json()) as { receipts: Array<Record<string, unknown>> }).receipts;
}

function receiptFor({ version, hash, operation }: ModelStatusRecord, node = 'other') {
	return { version, hash, operation, node, status: 'applied' };
}

it('reports a receipt sent before any table is published', async () => {
	const early = { version: 1, hash: 'h', operation: 'o', node: 'other', status: 'applied' };
	expect(await (await send(early)).json()).toEqual(refused);
	expect(await receipts()).toMatchObject([{ version: 0, reason: 'no table published' }]);
});

it('accepts a receipt built only from the pull reply, and replaying it changes nothing', async () => {
	await publish('op-1', noon);
	const receipt = receiptFor(await pulledTable());
	const expected = {
		node: 'other',
		version: 1,
		state: 'applied',
		would_accept: true,
		reason: null,
		received_at: noon
	};
	for (let sent = 0; sent < 2; sent++) {
		const reply = await send(receipt);
		expect(reply.headers.get('cache-control')).toBe('private, no-store');
		expect(reply.headers.get('x-content-type-options')).toBe('nosniff');
		expect([reply.status, await reply.json()]).toEqual([200, accepted]);
		expect(await receipts()).toEqual([expected]);
	}
});

it('answers 200 and stores the reason for a receipt it would refuse', async () => {
	const receipt = receiptFor(await pulledTable());
	const cases = [
		['not json', 'missing or malformed policy delivery receipt'],
		[{ ...receipt, hash: undefined }, 'missing or malformed policy delivery receipt'],
		[{ ...receipt, hash: 'fnv1a-deadbeef' }, 'policy receipt identity mismatch'],
		[{ ...receipt, node: 'primary' }, 'policy receipt identity mismatch']
	] as const;
	for (const [body, reason] of cases) {
		const reply = await send(body);
		expect([reply.status, await reply.json()], reason).toEqual([200, refused]);
		expect(await receipts()).toMatchObject([{ node: 'other', would_accept: false, reason }]);
	}
});

it('keeps a rejected table visible as rejected', async () => {
	const receipt = { ...receiptFor(await pulledTable()), status: 'rejected' };
	expect(await (await send(receipt)).json()).toEqual(accepted);
	expect(await receipts()).toMatchObject([{ state: 'rejected', would_accept: true }]);
});

it('reports a receipt for an older version, and still serves the newer table', async () => {
	const older = receiptFor(await pulledTable());
	await publish('op-2', noon + 1);
	expect(await (await send(older)).json()).toEqual(refused);
	expect(await pulledTable()).toMatchObject({ version: 2, operation: 'op-2', set_at: noon + 1 });
	expect(await (await send(receiptFor(await pulledTable()))).json()).toEqual(accepted);
});

it('lets only a computer’s own live key report, and stores nothing for the rest', async () => {
	const receipt = receiptFor(await pulledTable());
	const before = await receipts();
	const shared = { node: 'unkeyed', secret: 'mock-shared-secret' };
	const refusals = [
		send(receipt, { unsigned: true }),
		send(receipt, { sent: JSON.stringify({ ...receipt, status: 'rejected' }) }),
		send(receipt, { at: noon - 10 * 60_000 }),
		send(receipt, { node: 'primary' }),
		send({ ...receipt, node: 'unkeyed' }, shared)
	];
	for (const reply of await Promise.all(refusals)) expect(reply.status).toBe(401);
	expect(await receipts()).toEqual(before);
	expect((await worker.call('/admin/revoke', { node: 'other' })).status).toBe(200);
	expect((await send(receipt)).status).toBe(401);
	expect(await receipts()).toEqual(before);
});
