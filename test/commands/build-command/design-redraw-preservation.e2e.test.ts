import { expect, test, vi } from 'vitest';
import { mockDesignPublisher } from '../../../src/commands/development-tooling/build-command/designDrawMock';
import { drawLayout } from '../../../src/commands/development-tooling/build-command/designFromReferences';
import { drawPageDesign } from '../../../src/commands/development-tooling/build-command/designPageDraw';
import type { DrawSession } from '../../../src/commands/development-tooling/build-command/designReferenceDrawing.types';
import { loadChromium } from '../../../src/services/planning-collaboration/design-canvas-service/loadChromium';
import type { RecordedDesignCall } from '../../support/design-split-fixture';
import { withTempDir, withTempRepo } from '../../support/temporary';
import {
	checkpointsBoard,
	commitPinnedCheckpointsCanvas,
	layoutSizes,
	markedCheckpointsHtml,
	mockCheckpointsSplitReply
} from './designRedrawFixture';

const runner = vi.hoisted(() => ({ call: vi.fn() }));
vi.mock(
	'../../../src/adapters/agents-providers/module-task-runner-adapter/structuredDesignCall',
	() => ({ structuredDesignCall: runner.call })
);

const feedback = 'Desktop fills the width with bigger text, same game-name colour on all sizes';

function redrawModel(
	opts: { count: number; includeRestore: boolean; fontFamily?: string },
	desktopPrompts: string[]
) {
	return async (_cwd: string, { prompt }: { prompt: string }) => {
		if (prompt.startsWith('Check the rendered artboards')) {
			const ids = [...prompt.matchAll(/^- (F\d+):/gm)].map((m) => m[1]);
			return {
				costUsd: 0,
				data: {
					findings: [],
					feedbackChecks: ids.map((id) => ({
						id,
						met: true,
						artboards: ['Desktop', 'Tablet', 'Phone'],
						evidence: 'Requirement satisfied in renders.'
					}))
				}
			};
		}
		const layout = /Draw the (\w+) layout/.exec(prompt)![1];
		if (layout === 'desktop') desktopPrompts.push(prompt);
		return {
			costUsd: 0,
			data: {
				title: 'GameCheckpointsPage: ' + layout,
				html: checkpointsBoard(layoutSizes[layout] ?? '390x844', opts)
			}
		};
	};
}

test(
	'redraw with --feedback loads pinned prior artboards and self-check fails if items, actions, or font family drop',
	() =>
		withTempRepo(async (repo) => {
			const call = await commitPinnedCheckpointsCanvas(repo);
			const prompts: string[] = [];
			const regressed = await drawPageDesign(
				repo.root,
				'GameCheckpointsPage',
				{ redraw: true, from: 'rev1', feedback, publish: false },
				{
					call,
					publisher: mockDesignPublisher,
					compareReferences: false,
					model: redrawModel({ count: 3, includeRestore: false }, prompts)
				}
			);
			expect(prompts[0]).toContain('Signal Tower Climb');
			expect(prompts[0]).toContain('Restore latest');
			expect(prompts[0]).toContain(feedback);
			expect(regressed.status).toBe('blocked');
			const problems = regressed.checks[0].problems
				.filter((p) => p.artboard === 'Desktop')
				.map((p) => p.problem)
				.join('\n');
			expect(problems).toMatch(/dropped.*(?:list|item)|3.*8/i);
			expect(problems).toMatch(/Restore latest/i);
			expect(problems).toMatch(/font/i);
		}),
	120_000
);

test(
	'redraw with --feedback passes self-check when all prior items, actions, and font family are kept',
	() =>
		withTempRepo(async (repo) => {
			const call = await commitPinnedCheckpointsCanvas(repo);
			const faithful = await drawPageDesign(
				repo.root,
				'GameCheckpointsPage',
				{ redraw: true, from: 'rev1', feedback, publish: false },
				{
					call,
					publisher: mockDesignPublisher,
					compareReferences: false,
					model: redrawModel(
						{ count: 8, includeRestore: true, fontFamily: 'system-ui, sans-serif' },
						[]
					)
				}
			);
			expect(faithful.status).toBe('review');
			expect(faithful.checks[0].problems).toEqual([]);
		}),
	120_000
);

test(
	'split rework passes Daniel feedback and existing section CSS to every section prompt',
	() =>
		withTempDir('design-split-rework-feedback-', async (root) => {
			const browser = await (await loadChromium(process.cwd())).launch();
			try {
				const seenPrompts: string[] = [];
				runner.call.mockReset();
				runner.call.mockImplementation(async (_cwd: string, req: RecordedDesignCall) => {
					seenPrompts.push(req.prompt);
					return mockCheckpointsSplitReply(req.model, req.prompt);
				});
				const session: DrawSession = { cwd: root, run: root, budget: 2, attempts: [], splitSections: true };
				await drawLayout(
					{
						root: process.cwd(),
						target: 'the page GameCheckpointsPage',
						layout: 'desktop',
						pictures: [],
						brief: `The request: The GameCheckpointsPage page.\n\nReview comments from Daniel:\n${feedback}`,
						compare: false,
						existingHtml: markedCheckpointsHtml()
					},
					{ session, browser }
				);
				expect(seenPrompts).toHaveLength(2);
				for (const prompt of seenPrompts) {
					expect(prompt).toContain(feedback);
					expect(prompt).toMatch(/font/i);
				}
				const gridPrompt = seenPrompts.find((p) => p.includes('id: grid'))!;
				expect(gridPrompt).toContain('grid-template-columns:repeat(3,minmax(0,1fr))');
			} finally {
				await browser.close();
			}
		}),
	60_000
);

test(
	'split rework honours full-width feedback in sharedCss and syncs updated Desktop CSS into Tablet',
	() =>
		withTempDir('design-split-rework-sync-', async (root) => {
			const browser = await (await loadChromium(process.cwd())).launch();
			try {
				const seenPrompts: string[] = [];
				runner.call.mockReset();
				runner.call.mockImplementation(async (_cwd: string, req: RecordedDesignCall) => {
					seenPrompts.push(req.prompt);
					return mockCheckpointsSplitReply(req.model, req.prompt);
				});
				const session: DrawSession = { cwd: root, run: root, budget: 2, attempts: [], splitSections: true };
				const widthFeedback =
					'Desktop content fills the full width (no inner frame), game name uses the same colour on all sizes.';
				const desktop = await drawLayout(
					{
						root: process.cwd(),
						target: 'the page GameCheckpointsPage',
						layout: 'desktop',
						pictures: [],
						brief: `The request: The GameCheckpointsPage page.\n\nReview comments from Daniel:\n${widthFeedback}`,
						compare: false,
						existingHtml: markedCheckpointsHtml('var(--hx-muted)'),
						reworkFeedback: widthFeedback
					},
					{ session, browser }
				);
				expect(desktop.html).not.toMatch(/max-width\s*:\s*72rem/i);
				expect(desktop.html).toMatch(/min-height\s*:\s*100d?vh/i);
				seenPrompts.length = 0;
				await drawLayout(
					{
						root: process.cwd(),
						target: 'the page GameCheckpointsPage',
						layout: 'tablet',
						pictures: [],
						brief: `The request: The GameCheckpointsPage page.\n\nReview comments from Daniel:\n${widthFeedback}\n\nKeep the exact content of this desktop artboard:\n\n${desktop.html}`,
						compare: false,
						existingHtml: markedCheckpointsHtml('var(--hx-accent)'),
						reworkFeedback: widthFeedback
					},
					{ session, browser }
				);
				expect(seenPrompts.find((p) => p.includes('id: grid'))).toContain('color:var(--hx-muted)');
			} finally {
				await browser.close();
			}
		}),
	60_000
);
