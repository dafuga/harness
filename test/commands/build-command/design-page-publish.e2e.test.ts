import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { designCanvasPublisher } from '../../../src/commands/development-tooling/build-command/designCanvasPublish';
import {
	mockDesignModel,
	mockDesignTracker
} from '../../../src/commands/development-tooling/build-command/designDrawMock';
import { drawPageDesign } from '../../../src/commands/development-tooling/build-command/designPageDraw';
import type { PageDrawOptions } from '../../../src/commands/development-tooling/build-command/designPageDraw.types';
import { sectionPrompt } from '../../../src/commands/development-tooling/build-command/designSectionPrompts';
import { visionProblems } from '../../../src/commands/development-tooling/build-command/designSelfCheckReview';
import { loadChromium } from '../../../src/services/planning-collaboration/design-canvas-service/loadChromium';
import { seedEntitySplitCanvas } from '../../support/design-split-fixture';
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

test(
	'--no-publish draws locally without pushed HEAD or tracker artifacts and writes design-sheet.png',
	() =>
		withTempRepo(async (repository) => {
			repository.git('commit', '-qm', 'local only', '--allow-empty');
			repository.git('remote', 'add', 'origin', 'https://github.com/dafuga/harness.git');
			const tracker = mockDesignTracker();
			const receipt = await drawPageDesign(
				repository.root,
				'Pilot',
				{ publish: false } as PageDrawOptions,
				{
					call: tracker.call,
					publisher: designCanvasPublisher(repository.root),
					model: mockDesignModel('success'),
					compareReferences: false
				}
			);
			expect(receipt.status).toBe('review');
			expect(receipt.review).toBeUndefined();
			expect(commands(tracker.calls, 'artifact')).toEqual([]);
			expect(commands(tracker.calls, 'flag')).toEqual([]);
			expect(existsSync(join(repository.root, receipt.run, 'design-sheet.png'))).toBe(true);
		}),
	90_000
);

function parallelVisionShots(root: string) {
	const bytes = Buffer.from(
		'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==',
		'base64'
	);
	return ['Desktop', 'Tablet', 'Phone'].flatMap((artboard) =>
		(['light', 'dark'] as const).map((theme) => ({
			artboard,
			theme,
			path: join(root, `${artboard}.${theme}.png`),
			bytes,
			sha256: '0',
			width: 390,
			height: 844
		}))
	);
}

test('sectionPrompt keeps forbidden-tag rules even when inputs exceed 11k characters', () => {
	const bigPrompt = sectionPrompt(
		{
			root: process.cwd(),
			target: 'the page VaultEntriesPage',
			layout: 'desktop',
			pictures: [],
			brief: 'Vault',
			compare: false
		},
		{ title: 'Vault', pageClass: 'vp', sharedCss: '.vp{padding:24px}'.repeat(90), sections: [] },
		{
			id: 's1',
			title: 'Entries',
			kind: 'list',
			spec: 'Grid',
			sourceHtml: '<div>r</div>'.repeat(400)
		},
		{
			size: { width: 1440, height: 900 },
			allowedTokens: Array.from({ length: 260 }, (_, i) => `--hx-token-long-name-${i}`)
		}
	);
	expect(bigPrompt).toMatch(/Return ONLY \{"css","html"\}.*Forbidden tags:.*<form>/s);
});

test(
	'visionProblems parallelizes per-artboard review calls when parallelCalls is enabled',
	() =>
		withTempDir('design-parallel-review-', async (root) => {
			const browser = await (await loadChromium(process.cwd())).launch();
			try {
				const service = await seedEntitySplitCanvas(root, 'entity-par');
				let inFlight = 0,
					maxInFlight = 0;
				const call = async () => {
					maxInFlight = Math.max(maxInFlight, ++inFlight);
					await new Promise((r) => setTimeout(r, 40));
					inFlight--;
					return { costUsd: 0.01, data: { findings: [] } };
				};
				const session = {
					cwd: root,
					run: root,
					budget: 2,
					attempts: [],
					splitSections: true,
					parallelCalls: true,
					call
				} as never;
				await visionProblems(
					{
						session,
						browser,
						service,
						canvas: 'entity-par',
						target: 'the page EntityPage',
						round: 0
					},
					parallelVisionShots(root),
					[],
					(p) => p
				);
				expect(maxInFlight).toBeGreaterThanOrEqual(2);
			} finally {
				await browser.close();
			}
		}),
	90_000
);
