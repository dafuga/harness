import { expect, test } from 'vitest';
import { runHarness } from './support/cli';
import { withTempDir } from './support/temporary';

test(
	'build uses the offline tracker across CLI invocations',
	() =>
		withTempDir('build-command-', async (root) => {
			const call = async (...args: string[]) =>
				JSON.parse((await runHarness(['build', ...args], root)).stdout);
			const start = await call(
				'feature',
				'Offline walkthrough',
				'--goal',
				'Exercise the feature journey',
				'--mock'
			);
			expect(start.status).toBe('review');
			expect(start.observations.map((o: { stage: string }) => o.stage)).toEqual([
				'inventory',
				'design'
			]);
			expect(await call('continue', start.item, '--mock')).toEqual(start);
			const end = await call('continue', start.item, '--mock', '--mock-review', start.item);
			expect(end.observations.at(-1)).toMatchObject({ stage: 'video', costUsd: 0 });
			expect(end.status).toBe('complete');
			expect(await call('status', start.item, '--mock', '--json')).toEqual(end);
		}),
	30_000
);
