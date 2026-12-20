import { expect, test } from 'vitest';
import { TrackerSyncAuthService } from '../../../src/services/networking-security/TrackerSyncAuthService';
import { fixture, noon } from './support/jobWorker';

const root = '/sync/agent-controls/';
const run = { id: 9, item_id: 'sample', project: 'Hub', state: 'running', started_at: 1 };
const target = { project: run.project, host: 'primary', run: run.id };
const command = { ...target, requestId: 'one', position: 0, action: 'pause' };

test('signed controls wait for the current host, reject changed requests and replay receipts', async () => {
	const { mf, call, enable } = await fixture();
	try {
		expect((await call(root + 'reserve', command)).status).toBe(503);
		await enable('starts');
		expect((await call('/sync/machine', { runs: [run] })).status).toBe(200);
		expect((await call(root + 'reserve', { ...command, actor: 'other' })).status).toBe(400);
		expect((await call(root + 'reserve', command)).status).toBe(202);
		expect((await call(root + 'reserve', { ...command, action: 'resume' })).status).toBe(409);
		const receipt = { ...command, actor: 'owner', status: 'pending' };
		expect(await (await call(root + 'poll', {})).json()).toEqual({ commands: [receipt] });
		const result = { ...receipt, status: 'applied' };
		expect((await call(root + 'result', { ...result, host: 'other' })).status).toBe(409);
		expect(await (await call(root + 'result', result)).json()).toEqual({ accepted: true });
		expect(await (await call(root + 'reserve', command)).json()).toEqual(result);
		expect(await (await call(root + 'state', target)).json()).toEqual({
			position: 1,
			paused: true,
			pending: false
		});
		expect(
			(
				await call(root + 'reserve', {
					...command,
					action: 'resume',
					requestId: 'two',
					position: 1
				})
			).status
		).toBe(202);
		await call('/sync/machine', { runs: [{ ...run, state: 'finished', ended_at: 2 }] });
		expect(await (await call(root + 'poll', {})).json()).toEqual({ commands: [] });
		await call('/admin/revoke', { node: 'primary' });
		expect((await call(root + 'poll', {})).status).toBe(401);
	} finally {
		await mf.dispose();
	}
});

test('a separately authenticated host cannot act as owner or read another queue', async () => {
	const { mf, call, enable } = await fixture();
	try {
		await enable('starts');
		await call('/sync/machine', { runs: [run] });
		expect((await call(root + 'reserve', command)).status).toBe(202);
		const other = (name: string, input: unknown) => {
			const body = JSON.stringify(input),
				pathAndQuery = root + name;
			const authorization = new TrackerSyncAuthService('mock-scoped-other').authorizationHeader(
				{ method: 'POST', pathAndQuery, body },
				noon
			);
			return mf.dispatchFetch('http://localhost' + pathAndQuery, {
				method: 'POST',
				headers: { authorization, 'x-tracker-node': 'other' },
				body
			});
		};
		expect((await other('state', target)).status).toBe(403);
		expect((await other('reserve', command)).status).toBe(403);
		expect(await (await other('poll', {})).json()).toEqual({ commands: [] });
		expect((await other('result', { ...command, actor: 'owner', status: 'applied' })).status).toBe(
			409
		);
	} finally {
		await mf.dispose();
	}
});
