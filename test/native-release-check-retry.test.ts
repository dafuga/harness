import { rmSync } from 'node:fs';
import { expect, test, vi } from 'vitest';
import { fixture, git } from './shared-checks.fixture';
import { retryNativeReleaseCheck } from '../scripts/retry-native-release-check';

test('an exact release candidate is rebased and resubmitted once per observed main', async () => {
	const inputs = fixture();
	const { repo, first, second } = inputs;
	try {
		git(repo, 'merge', '--ff-only', second);
		git(repo, 'switch', 'first');
		const submit = vi.fn(async (_item: string, _head: string) => 0);
		const retry = () =>
			retryNativeReleaseCheck(
				repo,
				{
					item: 'hhjnte8c7m',
					candidate: first,
					base: second
				},
				submit
			);
		await expect(retry()).resolves.toBe(0);
		const checked = git(repo, 'rev-parse', 'HEAD');
		expect(checked).not.toBe(first);
		expect(git(repo, 'merge-base', checked, second)).toBe(second);
		expect(git(repo, 'show', 'HEAD:src/utils/values.js')).toContain('export const top = 2');
		expect(submit).toHaveBeenCalledExactlyOnceWith('hhjnte8c7m', checked);
		await expect(retry()).rejects.toThrow('already reserved');
		expect(submit).toHaveBeenCalledOnce();
		expect(git(repo, 'rev-parse', 'refs/harness/native-release-retries/hhjnte8c7m/' + second)).toBe(
			first
		);
	} finally {
		rmSync(inputs.folder, { recursive: true, force: true });
	}
});
