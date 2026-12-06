import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Browser } from '@playwright/test';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import { drawLayout } from '../../../src/commands/development-tooling/build-command/designFromReferences';
import { loadSharedShell } from '../../../src/commands/development-tooling/build-command/designSharedShell';
import { selfCheck } from '../../../src/commands/development-tooling/build-command/designSelfCheck';
import type { DrawSession } from '../../../src/commands/development-tooling/build-command/designReferenceDrawing.types';
import { loadChromium } from '../../../src/services/planning-collaboration/design-canvas-service/loadChromium';
import {
	answerDesktopSplitCall,
	answerPhoneSplitCall,
	largeEntityDesktopHtml,
	seedEntitySplitCanvas,
	type RecordedDesignCall
} from '../../support/design-split-fixture';
import { withTempDir } from '../../support/temporary';

const runner = vi.hoisted(() => ({ call: vi.fn() }));
vi.mock(
	'../../../src/adapters/agents-providers/module-task-runner-adapter/structuredDesignCall',
	() => ({ structuredDesignCall: runner.call })
);

let browser: Browser;

beforeAll(async () => {
	browser = await (await loadChromium(process.cwd())).launch();
}, 60_000);

afterAll(async () => {
	await browser?.close();
});

function assertBoundedHaikuCalls(calls: RecordedDesignCall[], minCalls: number) {
	expect(calls.length).toBeGreaterThanOrEqual(minCalls);
	for (const call of calls) {
		expect(call.cli).toBe('claude');
		expect(call.model).toBe('claude-haiku-5-5');
		expect(call.effort).toBe('max');
		expect(call.limitMs).toBe(900_000);
		expect(call.prompt.length).toBeLessThanOrEqual(11_000);
	}
}

test('large desktop draw (HubAddSessionDialog) splits into bounded outline + per-section Haiku max calls and assembles valid HTML', () =>
	withTempDir('design-split-desktop-', async (root) => {
		const calls: RecordedDesignCall[] = [];
		runner.call.mockReset();
		runner.call.mockImplementation(async (_cwd: string, req: RecordedDesignCall) => {
			calls.push(req);
			return { model: req.model, costUsd: 0.01, data: answerDesktopSplitCall(req) };
		});
		const longSpec =
			'The request: HubAddSessionDialog desktop modal for picking a computer, project, model, and goal.\n' +
			Array.from({ length: 24 }, (_, i) => `- Requirement ${i + 1}: keep dialog layout crisp, accessible, and well-spaced across sections.`).join('\n');
		const session: DrawSession = { cwd: root, run: root, budget: 2, attempts: [] };
		const drawn = await drawLayout(
			{ root: process.cwd(), target: 'the page HubAddSessionDialog', layout: 'desktop', pictures: [], brief: longSpec, compare: false },
			{ session, browser }
		);
		assertBoundedHaikuCalls(calls, 4);
		expect(drawn.html).toContain('Add session');
		expect(drawn.html).toContain('Studio Mac');
		expect(drawn.html).toContain('Start session');
	}), 60_000);

test('large phone draw (EntityPage Phone) splits by extracted desktop sections so no single call receives the full desktop HTML', () =>
	withTempDir('design-split-phone-', async (root) => {
		const shell = await loadSharedShell(process.cwd());
		const desktopHtml = largeEntityDesktopHtml();
		expect(desktopHtml.length).toBeGreaterThan(4_000);
		const calls: RecordedDesignCall[] = [];
		runner.call.mockReset();
		runner.call.mockImplementation(async (_cwd: string, req: RecordedDesignCall) => {
			calls.push(req);
			return { model: req.model, costUsd: 0.01, data: answerPhoneSplitCall(req) };
		});
		const phoneBrief = 'The request: The EntityPage page.\n\nKeep the content, colour tokens and type of this desktop artboard:\n\n' + desktopHtml;
		const session: DrawSession = { cwd: root, run: root, budget: 2, attempts: [] };
		const drawn = await drawLayout(
			{ root: process.cwd(), target: 'the page EntityPage', layout: 'phone', pictures: [], brief: phoneBrief, compare: false, sharedShell: shell },
			{ session, browser }
		);
		assertBoundedHaikuCalls(calls, 4);
		for (const call of calls)
			expect(call.prompt.includes('Contract item 12') && call.prompt.includes('History item 12')).toBe(false);
		expect(drawn.html).toContain('Entity: BuildCommand');
		expect(drawn.html).toContain('Contract 1');
		expect(drawn.html).toContain('History 1');
		expect(drawn.html).toContain('All checks verified on main');
	}), 60_000);

test('selfCheck vision review splits multi-artboard renders into bounded <=2 image per-artboard Haiku max calls and merges findings', () =>
	withTempDir('design-split-review-', async (root) => {
		const run = join(root, 'run');
		mkdirSync(run, { recursive: true });
		const service = await seedEntitySplitCanvas(root, 'entity-split-review');
		const calls: RecordedDesignCall[] = [];
		runner.call.mockReset();
		runner.call.mockImplementation(async (_cwd: string, req: RecordedDesignCall) => {
			calls.push(req);
			const findings = req.prompt.includes('Phone light')
				? [{ artboard: 'Phone', theme: 'dark', problem: 'Low contrast on secondary label.' }]
				: [];
			return { model: req.model, costUsd: 0.005, data: { findings } };
		});
		const session: DrawSession = { cwd: root, run, budget: 2, attempts: [] };
		const check = await selfCheck({
			browser,
			service,
			root: process.cwd(),
			canvas: 'entity-split-review',
			target: 'the page EntityPage',
			round: 0,
			hasReferences: false,
			session
		});
		expect(calls).toHaveLength(3);
		for (const call of calls) {
			expect(call.cli).toBe('claude');
			expect(call.model).toBe('claude-haiku-5-5');
			expect(call.effort).toBe('max');
			expect(call.images.length).toBeLessThanOrEqual(2);
		}
		expect(check.problems).toEqual([
			{ artboard: 'Phone', theme: 'dark', problem: 'Low contrast on secondary label.' }
		]);
	}), 60_000);
