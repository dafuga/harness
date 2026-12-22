import { describe, expect, it, vi } from 'vitest';
import { serveAdminBackup } from '../src/lib/projects-sessions/backup/BackupServerFactory';
import type { BackupRequest } from '../src/lib/projects-sessions/backup/BackupServerFactory.types';

const status = { cadences: [] };
const request = (over: Partial<BackupRequest> = {}) => {
	const deps = vi.fn(() => ({ runner: { status: async () => status } }) as never);
	return {
		caller: { verified: 'admin', key: 'key-1' },
		isRevoked: () => false,
		active: () => true,
		deps,
		method: 'GET',
		path: '/admin/backup/status',
		body: '',
		...over
	};
};
const answer = async (input: BackupRequest) => {
	const response = await serveAdminBackup(input);
	expect(response.headers.get('cache-control')).toBe('private, no-store');
	return [response.status, await response.json()];
};

describe('BackupServerFactory', () => {
	it('answers an admin key, the same way when repeated', async () => {
		for (let i = 0; i < 2; i++) expect(await answer(request())).toEqual([200, status]);
	});

	it('refuses every other caller before the fence or the store is read', async () => {
		for (const over of [
			{ caller: undefined },
			{ caller: { verified: 'node', key: 'key-1' } },
			{ caller: { verified: 'shared', key: 'key-1' } },
			{ isRevoked: (key: string) => key === 'key-1' }
		]) {
			const active = vi.fn(() => true);
			const input = request({ active, ...over });
			expect(await answer(input)).toEqual([401, { error: 'unauthorized' }]);
			expect(active).not.toHaveBeenCalled();
			expect(input.deps).not.toHaveBeenCalled();
		}
	});

	it('refuses while the job is inactive or the bucket is not bound', async () => {
		const input = request({ active: () => false });
		expect(await answer(input)).toEqual([503, { error: 'job inactive' }]);
		expect(input.deps).not.toHaveBeenCalled();
		expect(await answer(request({ deps: () => null }))).toEqual([
			503,
			{ error: 'backup binding missing' }
		]);
	});

	it('refuses an unknown route and a bad cadence', async () => {
		expect(await answer(request({ path: '/admin/backup/restore' }))).toEqual([
			404,
			{ error: 'not found' }
		]);
		for (const path of ['/admin/backup/run', '/admin/backup/verify'])
			expect(await answer(request({ method: 'POST', path, body: '{"cadence":"weekly"}' }))).toEqual(
				[400, { error: 'cadence must be hourly or daily' }]
			);
	});
});
