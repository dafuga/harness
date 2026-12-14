import { expect, test } from 'vitest';
import { setScope } from '../../src/components/projects-sessions/personalScopeClient';
import { PersonalMockStore } from '../../src/lib/projects-sessions/personalMockStore';
import { personalScopeData } from '../../src/lib/projects-sessions/personalScopeData';
import type { BrowserApi } from '../../src/utils/browserApi';

test('personalScopeData validates scope, updates store, and fails closed when store is unavailable', () => {
	const store = new PersonalMockStore();
	const data = personalScopeData(store);
	expect(data.setScope('work')).toEqual({ scope: 'work' });
	expect(data.setScope('personal')).toEqual({ scope: 'personal' });
	expect(data.setScope('both')).toEqual({ scope: 'both' });

	expect(() => data.setScope('invalid')).toThrow(/scope/);
	expect(() => personalScopeData(null).setScope('work')).toThrow(/unavailable/);
	expect(personalScopeData(null, { allowLiveFallback: true }).readWorkspace()).toMatchObject({
		mock: false,
		scope: 'both'
	});
	expect(() => personalScopeData(null).readWorkspace()).toThrow(/unavailable/);
});

test('setScope transport sends POST /api/hub-personal with action set-scope and rejects bad scope', async () => {
	const calls: unknown[] = [];
	const api = {
		send: async (method: string, path: string, body: unknown) => {
			calls.push({ method, path, body });
			return { scope: (body as { scope: string }).scope };
		}
	} as unknown as BrowserApi;

	expect(await setScope(api, 'personal')).toEqual({ scope: 'personal' });
	expect(calls).toEqual([
		{ method: 'POST', path: '/api/hub-personal', body: { action: 'set-scope', scope: 'personal' } }
	]);
	expect(() => setScope(api, 'bad' as unknown as 'work')).toThrow(/scope/);
});
