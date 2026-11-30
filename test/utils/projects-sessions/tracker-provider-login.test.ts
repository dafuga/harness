import { expect, test } from 'vitest';
import { trackerProviderLogin } from '../../../src/utils/projects-sessions/trackerProviderLogin';

test('recognizes a locally authenticated profile without exposing its identity', async () => {
	const result = await trackerProviderLogin('claude', async (command) => {
		expect(command).toEqual(['claude', 'auth', 'status', '--json']);
		return {
			code: 0,
			stdout: '{"loggedIn":true,"authMethod":"claude.ai","email":"fixture"}',
			stderr: ''
		};
	});
	expect(result).toBe('signed-in');
});

test('distinguishes missing profiles, missing executables and unavailable readbacks', async () => {
	expect(
		await trackerProviderLogin('codex', async () => ({
			code: 1,
			stdout: '',
			stderr: 'Not logged in'
		}))
	).toBe('missing');
	expect(await trackerProviderLogin('github', async () => null)).toBe('unavailable');
	expect(
		await trackerProviderLogin('google', async () => {
			throw new Error('Synthetic timeout');
		})
	).toBe('unknown');
});
