import { chmod, readFile, writeFile } from 'node:fs/promises';
import { delimiter, join } from 'node:path';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { resolveBuildItem } from '../../../src/commands/development-tooling/build-command/buildTracker';
import {
	mockDesignModel,
	mockDesignTracker
} from '../../../src/commands/development-tooling/build-command/designDrawMock';
import { drawPageDesign } from '../../../src/commands/development-tooling/build-command/designPageDraw';
import { designCanvasPublisher } from '../../../src/commands/development-tooling/build-command/designCanvasPublish';
import { ExpectedCliError } from '../../../src/core/errors';
import { withTempDir, withTempRepo } from '../../support/temporary';
import { commands, pushableRepo } from './designPageDrawFixture';

/** `tracker check` exits 4 when it lists ignored items, however loosely they resemble the title. */
const unrelated = { id: 'ignored001', title: 'Another request', project: 'harness' };
const item = { id: 'abcdefgh12', title: 'Build page: Pilot', project: 'harness' };

afterEach(() => vi.unstubAllEnvs());

/** Draws the pilot against an offline tracker that first applies the real tracker's refusal. */
function asksForReview(refuse: (args: string[], answers: number[]) => void) {
	return withTempDir('design-draw-remote-', (remote) =>
		withTempRepo(async (repository) => {
			await pushableRepo(repository, join(remote, 'origin.git'));
			const tracker = mockDesignTracker([]);
			const receipt = await drawPageDesign(
				repository.root,
				'Pilot',
				{},
				{
					publisher: designCanvasPublisher(repository.root),
					model: mockDesignModel('success'),
					call: async (args: string[], answers: number[] = [0]) => {
						refuse(args, answers);
						return tracker.call(args, answers);
					}
				}
			);
			expect(receipt.status).toBe('review');
			expect(commands(tracker.calls, 'flag')).toHaveLength(1);
		})
	);
}

describe('tracker check with an ignored look-alike', () => {
	test('a build request is still resolved and created with auto-launch disabled', () =>
		withTempDir('tracker-check-', async (bin) => {
			const log = join(bin, 'calls.log');
			const listed = JSON.stringify({ ignored: [unrelated], open: [] });
			const script = [
				'#!/bin/sh',
				`printf '%s\\n' "$*" >> '${log}'`,
				`if [ "$1" = check ]; then echo '${listed}'; exit 4; fi`,
				`echo '${JSON.stringify(item)}'`
			];
			await writeFile(join(bin, 'tracker'), script.join('\n') + '\n');
			await chmod(join(bin, 'tracker'), 0o755);
			vi.stubEnv('PATH', bin + delimiter + process.env.PATH);
			expect(await resolveBuildItem('page', 'Pilot')).toMatchObject({ id: item.id });
			const logged = (await readFile(log, 'utf8')).trim().split('\n');
			expect(logged.some((line) => line.startsWith('add ') && line.includes('--later'))).toBe(true);
			expect(logged).toContain(`unlaunch ${item.id} --never`);
		}));

	test(
		'a passing design is still asked for review',
		() =>
			asksForReview((args, answers) => {
				if (args[0] === 'check' && !answers.includes(4))
					throw new ExpectedCliError('Tracker check failed (exit 4).');
			}),
		90_000
	);

	test(
		'a new review item is added although the tracker refuses a look-alike',
		() =>
			asksForReview((args) => {
				if (args[0] === 'add' && !args.includes('--force'))
					throw new ExpectedCliError('Tracker add failed (exit 4).');
			}),
		90_000
	);
});
