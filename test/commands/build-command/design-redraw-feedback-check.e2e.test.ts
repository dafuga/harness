import { expect, test, vi } from 'vitest';
import { mockDesignPublisher } from '../../../src/commands/development-tooling/build-command/designDrawMock';
import {
	feedbackCheckProblems,
	parseFeedbackRequirements
} from '../../../src/commands/development-tooling/build-command/designFeedbackChecks';
import { drawPageDesign } from '../../../src/commands/development-tooling/build-command/designPageDraw';
import type { DrawSession } from '../../../src/commands/development-tooling/build-command/designReferenceDrawing.types';
import { selfCheck } from '../../../src/commands/development-tooling/build-command/designSelfCheck';
import { reviewPrompt } from '../../../src/commands/development-tooling/build-command/designSelfCheckReview';
import { DesignCanvasService } from '../../../src/services/planning-collaboration/design-canvas-service/DesignCanvasService';
import { loadChromium } from '../../../src/services/planning-collaboration/design-canvas-service/loadChromium';
import type { RecordedDesignCall } from '../../support/design-split-fixture';
import { withTempDir, withTempRepo } from '../../support/temporary';
import {
	checkpointsBoard,
	commitPinnedCheckpointsCanvas,
	layoutSizes
} from './designRedrawFixture';

const runner = vi.hoisted(() => ({ call: vi.fn() }));
vi.mock(
	'../../../src/adapters/agents-providers/module-task-runner-adapter/structuredDesignCall',
	() => ({ structuredDesignCall: runner.call })
);

const multiPointFeedback =
	'Still wrong: (1) game name colour still differs - grey on desktop and phone, green on tablet; use ONE colour on all sizes; ' +
	'(2) phone regressed: tiles became narrow with oversized text, titles wrap to 3-5 lines - use compact phone tile size and text; ' +
	'(3) desktop text still small - bump one step.';

function unmetFeedbackModel(reviewPrompts: string[]) {
	return async (_cwd: string, { prompt }: { prompt: string }) => {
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
	};
}

function seedCheckpointsCanvas(root: string): DesignCanvasService {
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
	return service;
}

test('parseFeedbackRequirements extracts numbered points and feedbackCheckProblems fails unmet or omitted items', () => {
	const reqs = parseFeedbackRequirements(multiPointFeedback);
	expect(reqs.map((r) => r.id)).toEqual(['F1', 'F2', 'F3']);
	expect(reqs[0].artboards).toEqual(['Desktop', 'Tablet', 'Phone']);
	expect(reqs[1].artboards).toEqual(['Phone']);
	expect(reqs[2].artboards).toEqual(['Desktop']);
	const probs = feedbackCheckProblems(
		reqs,
		[
			{ id: 'F1', met: true, artboards: ['Desktop', 'Tablet', 'Phone'], evidence: 'Consistent.' },
			{ id: 'F2', met: false, artboards: ['Phone'], evidence: 'Still wraps 3 lines.' }
		],
		['Desktop', 'Tablet', 'Phone']
	);
	expect(probs.some((p) => p.artboard === 'Phone' && /F2/.test(p.problem))).toBe(true);
	expect(probs.some((p) => p.artboard === 'Desktop' && /F3.*not verified/i.test(p.problem))).toBe(
		true
	);
});

test(
	'redraw self-check turns each feedback point into an explicit requirement and fails when any point is unmet',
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
					model: unmetFeedbackModel(reviewPrompts)
				}
			);
			expect(reviewPrompts.length).toBeGreaterThan(0);
			expect(reviewPrompts[0]).toContain('F1:');
			expect(reviewPrompts[0]).toContain('F2:');
			expect(reviewPrompts[0]).toContain('F3:');
			expect(reviewPrompts[0]).toContain('use ONE colour on all sizes');
			expect(unmet.status).toBe('blocked');
			const first = unmet.checks[0].problems;
			expect(first.some((p) => p.artboard === 'Phone' && /F2/.test(p.problem))).toBe(true);
			expect(first.some((p) => p.artboard === 'Desktop' && /F3/.test(p.problem))).toBe(true);
		}),
	120_000
);

test(
	'split self-check runs a cross-size feedback verification with all three sizes and fails when a point is omitted or unmet',
	() =>
		withTempDir('design-split-feedback-check-', async (root) => {
			const browser = await (await loadChromium(process.cwd())).launch();
			try {
				const service = seedCheckpointsCanvas(root);
				const seenCalls: RecordedDesignCall[] = [];
				runner.call.mockReset();
				runner.call.mockImplementation(async (_cwd: string, req: RecordedDesignCall) => {
					seenCalls.push(req);
					const feedbackChecks = req.prompt.includes('F1:')
						? [
								{ id: 'F1', met: false, artboards: ['Tablet'], evidence: 'Tablet is green.' },
								{ id: 'F2', met: true, artboards: ['Phone'], evidence: 'Phone titles fit.' }
							]
						: undefined;
					return {
						model: req.model,
						costUsd: 0.005,
						data: { findings: [], ...(feedbackChecks ? { feedbackChecks } : {}) }
					};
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
				const fbCall = seenCalls.find((c) => c.prompt.includes('F1:'));
				expect(fbCall?.prompt).toContain('Desktop light');
				expect(fbCall?.prompt).toContain('Tablet light');
				expect(fbCall?.prompt).toContain('Phone light');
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

test('reviewPrompt keeps feedback requirements on a single-artboard non-split redraw', async () => {
	const cwd = process.cwd();
	const prompt = await reviewPrompt(
		{
			session: { cwd, run: cwd, budget: 1, attempts: [] },
			browser: {} as never,
			service: {} as never,
			root: cwd,
			canvas: 'single-board',
			target: 'the page GameCheckpointsPage',
			round: 0,
			hasReferences: true,
			reworkFeedback: multiPointFeedback
		},
		[{ artboard: 'Desktop', theme: 'light', path: 'd.png', bytes: Buffer.alloc(0), sha256: 'a', width: 1440, height: 900 }],
		[]
	);
	expect(prompt).toContain('F1:');
	expect(prompt).toContain('feedbackChecks');
});
