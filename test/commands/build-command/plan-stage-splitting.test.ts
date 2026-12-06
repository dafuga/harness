import { expect, test, vi } from 'vitest';
import { runDesignStages } from '../../../src/commands/development-tooling/build-command/designPlanStages';
import { planCallLimits } from '../../../src/commands/development-tooling/build-command/planCallDeadline';
import { selectElements } from '../../../src/commands/development-tooling/build-command/selectDesignCrops';
import { reviewDesignCrops } from '../../../src/commands/development-tooling/build-command/reviewDesignCrops';
import { stageSession } from '../../../src/commands/development-tooling/build-command/designPlanProposal';
import { privateBrowsersRunFixture } from '../../support/build-plan-private-browsers-fixture';
import {
	answerPlanCall,
	classifyPlanPrompt,
	fakeCropPage,
	makePlanRows,
	type RecordedPlanCall
} from '../../support/build-plan-split-mock';
import { withTempDir } from '../../support/temporary';

const runner = vi.hoisted(() => ({ call: vi.fn() }));
vi.mock(
	'../../../src/adapters/agents-providers/module-task-runner-adapter/structuredDesignCall',
	() => ({ structuredDesignCall: runner.call })
);

function assertHaikuBudget(calls: RecordedPlanCall[]) {
	expect(planCallLimits({}).deadlineMs).toBe(900_000);
	expect(calls.length).toBeGreaterThan(3);
	for (const call of calls) {
		expect(call.cli).toBe('claude');
		expect(call.model).toBe('claude-haiku-5-5');
		expect(call.effort).toBe('max');
		expect(call.prompt.length).toBeLessThanOrEqual(4_800);
	}
}

function assertPrivateBrowsersSplit(
	result: Awaited<ReturnType<typeof runDesignStages>>,
	calls: RecordedPlanCall[]
) {
	const mainSteps = result.steps.filter((s) => s.stage.startsWith('main'));
	expect(mainSteps.length).toBeGreaterThanOrEqual(2);
	expect(mainSteps.every((s) => s.stage.startsWith('main-part-'))).toBe(true);
	expect(result.main.sections.map((s) => s.name)).toEqual(['Running browsers', 'Running summary footer']);

	expect(result.steps.filter((s) => s.stage.startsWith('data-part-')).length).toBeGreaterThanOrEqual(2);
	expect(result.steps.filter((s) => s.stage.startsWith('data-match-')).length).toBeGreaterThanOrEqual(2);
	for (const call of calls.filter((c) => classifyPlanPrompt(c.prompt) === 'data-match'))
		expect(call.prompt.split('\n').filter((l) => l.startsWith('- packages/')).length).toBeLessThanOrEqual(14);
	expect(result.data.data.find((d) => d.name === 'Running browser sessions source')).toMatchObject({
		repoPath: 'packages/hub/src/services/networking-security/LinkedHomeService.ts',
		status: 'changes'
	});

	const sharedSteps = result.steps.filter((s) => s.stage.startsWith('shared'));
	expect(sharedSteps.length).toBeGreaterThanOrEqual(2);
	expect(sharedSteps.every((s) => s.stage.startsWith('shared-part-'))).toBe(true);
	expect(result.shared.components.map((c) => c.name)).toEqual([
		'Action button',
		'Status pill',
		'Browser session card'
	]);
}

test('PrivateBrowsersPage (run-fTXUmP) splits data, main, and shared stages into bounded Haiku max per-region calls and merges deterministically', () =>
	withTempDir('plan-split-private-browsers-', async (root) => {
		const { boards, library } = privateBrowsersRunFixture();
		const calls: RecordedPlanCall[] = [];
		runner.call.mockReset();
		runner.call.mockImplementation(async (_cwd: string, req: RecordedPlanCall) => {
			calls.push(req);
			return { model: req.model, costUsd: 0.005, data: answerPlanCall(req) };
		});
		const result = await runDesignStages(
			{ name: 'PrivateBrowsersPage', cwd: root, budget: 2 },
			root,
			boards,
			library
		);
		assertHaikuBudget(calls);
		assertPrivateBrowsersSplit(result, calls);
	}));

test('selectElements splits oversized multi-part pages into bounded <=3 part Haiku max calls', () =>
	withTempDir('plan-split-elements-', async (root) => {
		const primary = privateBrowsersRunFixture().boards[0];
		const calls: RecordedPlanCall[] = [];
		runner.call.mockReset();
		runner.call.mockImplementation(async (_cwd: string, req: RecordedPlanCall) => {
			calls.push(req);
			const parts = JSON.parse(req.prompt.split('\n').find((l) => l.startsWith('Parts: '))!.slice(7)) as { name: string }[];
			return {
				model: req.model,
				costUsd: 0.004,
				data: { items: parts.map((p) => ({ name: p.name, ids: [p.name.startsWith('Section') ? 'e53' : 'e74'] })) }
			};
		});
		const session = stageSession({ name: 'PrivateBrowsersPage', cwd: root, budget: 2 }, root);
		const rows = makePlanRows(['Section A', 'Section B', 'Part 1', 'Part 2', 'Part 3', 'Part 4', 'Part 5'], primary.picture);
		const page = fakeCropPage() as unknown as Parameters<typeof selectElements>[0]['page'];
		await selectElements({ page, session, board: primary.picture, elements: primary.elements, layouts: primary.layouts ?? [] }, rows, { index: 0, rung: 0 });
		expect(calls.length).toBeGreaterThanOrEqual(3);
		for (const call of calls) {
			expect(call.model).toBe('claude-haiku-5-5');
			expect(call.effort).toBe('max');
			const parts = JSON.parse(call.prompt.split('\n').find((l) => l.startsWith('Parts: '))!.slice(7)) as unknown[];
			expect(parts.length).toBeLessThanOrEqual(3);
		}
	}));

test('vision-check splits large 1440px page crops into bounded <=2 image calls per Haiku max request', () =>
	withTempDir('plan-split-vision-', async (root) => {
		const primary = privateBrowsersRunFixture().boards[0];
		const calls: RecordedPlanCall[] = [];
		const pickByName: Record<string, string> = {
			'Running browsers': 'e53',
			'Browser session card': 'e54',
			'Status pill': 'e69',
			'Action button': 'e74'
		};
		runner.call.mockReset();
		runner.call.mockImplementation(async (_cwd: string, req: RecordedPlanCall) => {
			calls.push(req);
			if (req.prompt.startsWith('Select rendered elements')) {
				const parts = JSON.parse(req.prompt.split('\n').find((l) => l.startsWith('Parts: '))!.slice(7)) as { name: string }[];
				return { model: req.model, costUsd: 0.002, data: { items: parts.map((p) => ({ name: p.name, ids: [pickByName[p.name] ?? 'e54'] })) } };
			}
			const rows = JSON.parse(req.prompt.split('\n').find((l) => l.startsWith('Rows: '))!.slice(6)) as { name: string }[];
			return { model: req.model, costUsd: 0.002, data: { items: rows.map((r) => ({ name: r.name, problem: 'none', reason: 'Visible content' })) } };
		});
		const session = stageSession({ name: 'PrivateBrowsersPage', cwd: root, budget: 2 }, root);
		const page = fakeCropPage() as unknown as Parameters<typeof reviewDesignCrops>[0]['page'];
		await reviewDesignCrops(
			{ page, session, board: primary.picture, elements: primary.elements, layouts: primary.layouts ?? [] },
			[
				{ name: 'PrivateBrowsersPage', description: 'Entire page', file: primary.picture.file },
				{ name: 'Running browsers', description: 'Browser cards', file: 'main-0.png' },
				{ name: 'Browser session card', description: 'Card', file: 'shared-0.png' },
				{ name: 'Status pill', description: 'Status badge', file: 'shared-1.png' },
				{ name: 'Action button', description: 'Open viewer button', file: 'shared-2.png' }
			]
		);
		const visionCalls = calls.filter((c) => c.prompt.startsWith('Inspect each crop'));
		expect(visionCalls.length).toBeGreaterThanOrEqual(3);
		for (const call of visionCalls) {
			expect(call.model).toBe('claude-haiku-5-5');
			expect(call.effort).toBe('max');
			expect(call.images.length).toBeLessThanOrEqual(2);
		}
	}));
