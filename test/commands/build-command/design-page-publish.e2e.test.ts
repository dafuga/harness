import { join } from 'node:path';
import { expect, test } from 'vitest';
import { designCanvasPublisher } from '../../../src/commands/development-tooling/build-command/designCanvasPublish';
import {
	mockDesignModel,
	mockDesignTracker
} from '../../../src/commands/development-tooling/build-command/designDrawMock';
import { drawPageDesign } from '../../../src/commands/development-tooling/build-command/designPageDraw';
import { withTempDir, withTempRepo } from '../../support/temporary';
import type { TemporaryRepo } from '../../support/temporary.types';
import { approvedBy, commands, pushableRepo } from './designPageDrawFixture';

/** The live orchestration and publisher, with only the model and the tracker standing in. */
function liveDraw(repository: TemporaryRepo, scenario: string, costUsd = 0, seeded: string[] = []) {
	const model = mockDesignModel(scenario);
	const tracker = mockDesignTracker(seeded);
	const asked: string[] = [];
	const run = () =>
		drawPageDesign(
			repository.root,
			'Pilot',
			{},
			{
				call: tracker.call,
				publisher: designCanvasPublisher(repository.root),
				model: async (cwd, request) => {
					asked.push(request.prompt);
					return { ...(await model(cwd, request)), costUsd };
				}
			}
		);
	return { run, tracker, asked };
}

test(
	'a passing design is pushed on its own branch and pinned, leaving the checkout alone',
	() =>
		withTempDir('design-draw-remote-', (remote) =>
			withTempRepo(async (repository) => {
				const bare = await pushableRepo(repository, join(remote, 'origin.git'));
				const head = repository.git('rev-parse', 'HEAD');
				const receipt = await liveDraw(repository, 'success').run();
				const commit = /tree\/([0-9a-f]{40})\/designs\/pilot$/.exec(receipt.review!.design)![1];
				expect(bare('show', commit + ':designs/pilot/Tablet.html')).toContain('834x1194');
				expect(bare('branch', '--contains', commit)).toContain('design/pilot-');
				expect(repository.git('rev-parse', 'HEAD')).toBe(head);
				expect(repository.git('status', '--porcelain')).toBe('');
				expect(await approvedBy(receipt)).toMatchObject({ revision: commit });
			})
		),
	90_000
);

test(
	'a repeated failure notes the open item, and spend past the budget stops without a review',
	() =>
		withTempDir('design-draw-remote-', (remote) =>
			withTempRepo(async (repository) => {
				await pushableRepo(repository, join(remote, 'origin.git'));
				const again = liveDraw(repository, 'design-fail', 0, ['Design self-check failed: Pilot']);
				expect((await again.run()).failure!.item).toBe('seeded1');
				expect(commands(again.tracker.calls, 'add')).toEqual([]);
				expect(commands(again.tracker.calls, 'note')[0][1]).toBe('seeded1');
				const spent = liveDraw(repository, 'success', 1.2);
				const receipt = await spent.run();
				expect(receipt).toMatchObject({ status: 'blocked', costUsd: 2.4, budgetUsd: 2 });
				expect(receipt.reason).toMatch(/budget exhausted/);
				expect(spent.asked).toHaveLength(2);
				expect(commands(spent.tracker.calls, 'flag')).toHaveLength(1);
				expect(commands(spent.tracker.calls, 'add')).toHaveLength(1);
			})
		),
	90_000
);

test(
	'an unpushed checkout is refused before any model call',
	() =>
		withTempRepo(async (repository) => {
			repository.git('commit', '-qm', 'local only', '--allow-empty');
			repository.git('remote', 'add', 'origin', 'https://github.com/dafuga/harness.git');
			const draw = liveDraw(repository, 'success');
			await expect(draw.run()).rejects.toThrow(/Push HEAD/);
			expect(draw.asked).toEqual([]);
		}),
	30_000
);
