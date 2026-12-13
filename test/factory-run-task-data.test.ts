import { expect, it } from 'vitest';
import {
	hostOutsideAdapter,
	unwiredOutsideActions
} from '../src/commands/development-tooling/factory-command/factoryRunAdapters';
it('routes only typed task operations through an injected owner-bound data module', async () => {
	expect(unwiredOutsideActions(['d1:read', 'd1:write', 'd1:sql'])).toEqual(['d1:sql']);
	const raw = hostOutsideAdapter('.', '.');
	await expect(raw('d1', 'read', { operation: 'ReadTasks' })).rejects.toMatchObject({
		code: 'E_ACTION_NOT_WIRED'
	});
	const seen: string[] = [];
	const call = hostOutsideAdapter('.', '.', async (name, args) => {
		seen.push(name);
		return args;
	});
	expect(await call('d1', 'read', { operation: 'ReadTaskDetail', taskId: 'a' })).toEqual({
		taskId: 'a'
	});
	expect(
		await call('d1', 'write', {
			operation: 'ControlTask',
			taskId: 'a',
			action: 'stop',
			requestId: 'r'
		})
	).toMatchObject({ taskId: 'a' });
	for (const req of [
		{ operation: 'ReadTasks', sql: 'anything' },
		{ operation: 'ReadTasks', owner: 'a' },
		{ operation: 'OpenTaskChat' },
		{ operation: 'Unknown' }
	]) {
		await expect(call('d1', 'read', req)).rejects.toMatchObject({ code: 'E_BAD_ACTION_REQUEST' });
	}
	expect(seen).toEqual(['ReadTaskDetail', 'ControlTask']);
});
