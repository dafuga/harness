import { expect, test, vi } from 'vitest';
import { mockDesignPublisher } from '../../../src/commands/development-tooling/build-command/designDrawMock';
import { drawLayout } from '../../../src/commands/development-tooling/build-command/designFromReferences';
import { drawPageDesign } from '../../../src/commands/development-tooling/build-command/designPageDraw';
import type { DrawSession } from '../../../src/commands/development-tooling/build-command/designReferenceDrawing.types';
import { selfCheck } from '../../../src/commands/development-tooling/build-command/designSelfCheck';
import { DesignCanvasService } from '../../../src/services/planning-collaboration/design-canvas-service/DesignCanvasService';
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
		if (prompt.startsWith('Check the rendered artboards'))
			return { costUsd: 0, data: { findings: [] } };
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

const multiPointFeedback =
	'Still wrong: (1) game name colour still differs - grey on desktop and phone, green on tablet; use ONE colour on all sizes; ' +
	'(2) phone regressed: tiles became narrow with oversized text, titles wrap to 3-5 lines - use compact phone tile size and text; ' +
	'(3) desktop text still small - bump one step.';

test(
	'redraw self-check turns each feedback point into an explicit requirement and fails when any point is unmet or unverified',
	() =>
		withTempRepo(async (repo) => {
			const call = await commitPinnedCheckpointsCanvas(repo);
			const reviewPrompts: string[] = [];
			const unmet = await drawPageDesign(
				repo.root,
				'GameCheckpointsPage',
				{ redraw: true, from: 'rev1', feedback: multiPointFeedback, publish: false },
				{
					call,
					publisher: mockDesignPublisher,
					compareReferences: false,
					model: async (_cwd, { prompt }) => {
						if (prompt.startsWith('Check the rendered artboards')) {
							reviewPrompts.push(prompt);
							return {
								costUsd: 0,
								data: {
									findings: [],
									feedbackChecks: [
										{
											id: 'F1',
											met: true,
											artboards: ['Desktop', 'Tablet', 'Phone'],
											evidence: 'All three sizes use muted grey for the game name.'
										},
										{
											id: 'F2',
											met: false,
											artboards: ['Phone'],
											evidence: 'Phone titles still wrap to 3-4 lines inside narrow tiles.'
										},
										{
											id: 'F3',
											met: false,
											artboards: ['Desktop'],
											evidence: 'Desktop tile text is still noticeably smaller than tablet.'
										}
									]
								}
							};
						}
						const layout = /Draw the (\w+) layout/.exec(prompt)![1];
						return {
							costUsd: 0,
							data: {
								title: 'GameCheckpointsPage: ' + layout,
								html: checkpointsBoard(layoutSizes[layout] ?? '390x844', {
									count: 8,
									includeRestore: true,
									fontFamily: 'system-ui, sans-serif'
								})
							}
						};
					}
				}
			);
			expect(reviewPrompts.length).toBeGreaterThan(0);
			expect(reviewPrompts[0]).toContain('F1:');
			expect(reviewPrompts[0]).toContain('F2:');
			expect(reviewPrompts[0]).toContain('F3:');
			expect(reviewPrompts[0]).toContain('use ONE colour on all sizes');
			expect(reviewPrompts[0]).toContain('titles wrap to 3-5 lines');
			expect(reviewPrompts[0]).toContain('desktop text still small');
			expect(unmet.status).toBe('blocked');
			const firstProblems = unmet.checks[0].problems;
			expect(firstProblems.some((p) => p.artboard === 'Phone' && /F2/.test(p.problem))).toBe(true);
			expect(firstProblems.some((p) => p.artboard === 'Desktop' && /F3/.test(p.problem))).toBe(
				true
			);
		}),
	120_000
);

test(
	'split self-check runs a cross-size feedback verification with all three sizes and fails when a point is omitted or unmet',
	() =>
		withTempDir('design-split-feedback-check-', async (root) => {
			const browser = await (await loadChromium(process.cwd())).launch();
			try {
				const service = new DesignCanvasService(root);
				service.create('game-checkpoints-page-redraw', 'GameCheckpointsPage');
				for (const [name, size] of [
					['Desktop', { width: 1440, height: 900 }],
					['Tablet', { width: 834, height: 1194 }],
					['Phone', { width: 390, height: 844 }]
				] as const) {
					service.add('game-checkpoints-page-redraw', name, {
						title: name,
						html: checkpointsBoard(`${size.width}x${size.height}`, {
							count: 8,
							includeRestore: true,
							fontFamily: 'system-ui, sans-serif'
						}),
						size
					});
				}
				const seenCalls: RecordedDesignCall[] = [];
				runner.call.mockReset();
				runner.call.mockImplementation(async (_cwd: string, req: RecordedDesignCall) => {
					seenCalls.push(req);
					if (req.prompt.includes('F1:')) {
						return {
							model: req.model,
							costUsd: 0.005,
							data: {
								findings: [],
								feedbackChecks: [
									{
										id: 'F1',
										met: false,
										artboards: ['Tablet'],
										evidence: 'Tablet game name is green while Desktop and Phone are grey.'
									},
									{
										id: 'F2',
										met: true,
										artboards: ['Phone'],
										evidence: 'Phone titles fit on 1-2 lines.'
									}
									// F3 intentionally omitted -> must also fail as unverified
								]
							}
						};
					}
					return { model: req.model, costUsd: 0.005, data: { findings: [] } };
				});
				const session: DrawSession = {
					cwd: root,
					run: root,
					budget: 2,
					attempts: [],
					splitSections: true
				};
				const check = await selfCheck({
					session,
					browser,
					service,
					root: process.cwd(),
					canvas: 'game-checkpoints-page-redraw',
					target: 'the page GameCheckpointsPage',
					round: 0,
					hasReferences: true,
					reworkFeedback: multiPointFeedback
				});
				const feedbackCall = seenCalls.find((c) => c.prompt.includes('F1:'));
				expect(feedbackCall).toBeDefined();
				expect(feedbackCall!.prompt).toContain('Desktop light');
				expect(feedbackCall!.prompt).toContain('Tablet light');
				expect(feedbackCall!.prompt).toContain('Phone light');
				expect(check.problems.some((p) => p.artboard === 'Tablet' && /F1/.test(p.problem))).toBe(
					true
				);
				expect(check.problems.some((p) => p.artboard === 'Desktop' && /F3/.test(p.problem))).toBe(
					true
				);
			} finally {
				await browser.close();
			}
		}),
	120_000
);
