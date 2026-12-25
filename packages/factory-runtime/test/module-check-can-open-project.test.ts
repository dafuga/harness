import { describe, expect, it, vi } from 'vitest';
import { checkCanOpenProject } from '../src/workflows/factory-line/modules/checkCanOpenProject';

describe('check-can-open-project', () => {
	it('refuses a blank person or project without looking anything up', async () => {
		const open = vi.fn(async () => ({ id: 'p1' }));
		const check = checkCanOpenProject({ open });
		for (const [actor, project] of [
			['', 'p1'],
			['  ', 'p1'],
			['a1', ' ']
		])
			expect(await check(actor, project)).toEqual({ allowed: false, reason: 'blank' });
		expect(open).not.toHaveBeenCalled();
	});
	it('allows only what the lookup opens for that person', async () => {
		const check = checkCanOpenProject({
			open: async (actor, project) => (actor === 'a1' && project === 'p1' ? { id: 'p1' } : null)
		});
		expect(await check('a1', 'p1')).toEqual({ allowed: true, project: { id: 'p1' } });
		expect(await check('a2', 'p1')).toEqual({ allowed: false, reason: 'not-open' });
		expect(await check('a1', 'p2')).toEqual({ allowed: false, reason: 'not-open' });
	});
	it('passes a thrown refusal on and needs its setting', async () => {
		const refusal = new Error('forbidden');
		const check = checkCanOpenProject({ open: () => Promise.reject(refusal) });
		await expect(check('a1', 'p1')).rejects.toBe(refusal);
		expect(() => checkCanOpenProject({} as never)).toThrow(
			'Invalid check-can-open-project settings'
		);
	});
});
