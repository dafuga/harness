import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Browser } from '@playwright/test';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import { selfCheck } from '../../../src/commands/development-tooling/build-command/designSelfCheck';
import {
	composeSharedShellArtboard,
	loadSharedShell
} from '../../../src/commands/development-tooling/build-command/designSharedShell';
import type { DrawSession } from '../../../src/commands/development-tooling/build-command/designReferenceDrawing.types';
import { DesignCanvasService } from '../../../src/services/planning-collaboration/design-canvas-service/DesignCanvasService';
import { loadChromium } from '../../../src/services/planning-collaboration/design-canvas-service/loadChromium';
import type { RecordedDesignCall } from '../../support/design-split-fixture';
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

const visualFinding = {
	artboard: 'Phone',
	theme: 'dark',
	problem: 'The status chip text is cut off against the card edge.'
};

/** The drawing's own history: what a draw prompt and its fix feedback looked like. Never the reviewer's input. */
const drawingHistory =
	'DRAWING-HISTORY-SENTINEL: Correct the measured validation failure for the last artboard.';

/** A three-size Hub page; `copy` is the line the page shows, so a test can draw a code defect or not. */
async function seedCanvas(root: string, canvas: string, copy: string) {
	const shell = await loadSharedShell(process.cwd());
	const service = new DesignCanvasService(root);
	service.create(canvas, 'EntityPage');
	const specs = [
		{ name: 'Desktop', layout: 'desktop' as const, width: 1440, height: 900 },
		{ name: 'Tablet', layout: 'tablet' as const, width: 834, height: 1194 },
		{ name: 'Phone', layout: 'phone' as const, width: 390, height: 844 }
	];
	const body =
		'<style>.wp{padding:24px;display:flex;flex-direction:column;gap:16px}.wp-card{padding:12px;border:1px solid var(--hx-color-border);border-radius:10px;background:var(--hx-color-surface-card)}</style>' +
		`<div class="wp"><h1>Work overview</h1><article class="wp-card"><strong>Approve the production window</strong><p>${copy}</p></article></div>`;
	for (const spec of specs) {
		const composed = composeSharedShellArtboard(
			shell,
			'EntityPage',
			{ layout: spec.layout, size: spec },
			body
		);
		service.add(canvas, spec.name, { title: spec.name, html: composed.html, size: spec });
	}
	return service;
}

/** The fake provider: records every call and answers the review with the visual finding on the phone group. */
function recordReviews() {
	const calls: RecordedDesignCall[] = [];
	runner.call.mockReset();
	runner.call.mockImplementation(async (_cwd: string, req: RecordedDesignCall) => {
		calls.push(req);
		const findings = req.prompt.includes('Phone light') ? [visualFinding] : [];
		return { model: req.model, costUsd: 0.005, data: { findings } };
	});
	return calls;
}

function drawSession(root: string): DrawSession {
	const run = join(root, 'run');
	mkdirSync(run, { recursive: true });
	return {
		cwd: root,
		run,
		budget: 2,
		attempts: [
			{
				stage: 'phone',
				attempt: 1,
				model: 'claude-haiku-5-5',
				effort: 'max',
				minutes: 1,
				costUsd: 0.01,
				outcome: 'check failed',
				reason: drawingHistory
			}
		]
	};
}

async function check(root: string, service: DesignCanvasService, canvas: string, round = 0) {
	return selfCheck({
		browser,
		service,
		root: process.cwd(),
		canvas,
		target: 'the page EntityPage',
		round,
		hasReferences: false,
		session: drawSession(root)
	});
}

test(
	'a design with a code defect and a visual rule break gets the picture review too, with both in one fix list',
	() =>
		withTempDir('design-independent-review-both-', async (root) => {
			const service = await seedCanvas(root, 'work-both', 'Approval window overdue 20m');
			const calls = recordReviews();
			const result = await check(root, service, 'work-both');
			expect(calls.length).toBeGreaterThan(0);
			expect(
				result.problems.some((p) => /overdue 20m/.test(p.problem) && /Due now/.test(p.problem))
			).toBe(true);
			expect(result.problems).toContainEqual(visualFinding);
			expect(result.pictures.length).toBe(6);
		}),
	60_000
);

test(
	'the picture review runs every round: a clean design and a defective one make the same review calls',
	() =>
		withTempDir('design-independent-review-rounds-', async (root) => {
			const clean = await seedCanvas(root, 'work-clean', 'Approval due now');
			const cleanCalls = recordReviews();
			const cleanResult = await check(root, clean, 'work-clean', 1);
			const defective = await seedCanvas(root, 'work-bad', 'Approval window overdue 20m');
			const badCalls = recordReviews();
			const badResult = await check(root, defective, 'work-bad', 2);
			expect(cleanCalls.length).toBeGreaterThan(0);
			expect(badCalls.length).toBe(cleanCalls.length);
			expect(cleanResult.problems).toEqual([visualFinding]);
			expect(badResult.problems.length).toBeGreaterThan(cleanResult.problems.length);
		}),
	120_000
);

test(
	'a finding both checks make is listed once',
	() =>
		withTempDir('design-independent-review-dedupe-', async (root) => {
			const service = await seedCanvas(root, 'work-dupe', 'Approval window overdue 20m');
			const calls = recordReviews();
			runner.call.mockImplementation(async (_cwd: string, req: RecordedDesignCall) => {
				calls.push(req);
				return {
					model: req.model,
					costUsd: 0.005,
					data: { findings: [visualFinding, visualFinding] }
				};
			});
			const result = await check(root, service, 'work-dupe');
			expect(
				result.problems.filter((p) => p.problem === visualFinding.problem && p.artboard === 'Phone')
			).toHaveLength(1);
		}),
	60_000
);

test(
	'the reviewer is a fresh Haiku max call that sees only the rules and the renders, never the drawing history',
	() =>
		withTempDir('design-independent-review-fresh-', async (root) => {
			const service = await seedCanvas(root, 'work-fresh', 'Approval window overdue 20m');
			const calls = recordReviews();
			await check(root, service, 'work-fresh');
			expect(calls.length).toBeGreaterThan(0);
			for (const call of calls) {
				expect(call.cli).toBe('claude');
				expect(call.model).toBe('claude-haiku-5-5');
				expect(call.effort).toBe('max');
				expect(call.prompt).toContain('Rules:');
				expect(call.prompt).toContain('Product rules:');
				expect(call.prompt).toContain('Anti-patterns:');
				expect(call.images.length).toBeGreaterThan(0);
				expect(call.prompt).not.toContain(drawingHistory);
				expect(call.prompt).not.toMatch(
					/Correct the measured validation failure|self-check of your last artboard|Your last artboard/
				);
				expect(call.prompt).not.toMatch(/<style|<div|wp-card|Work overview/);
				expect(
					Object.keys(call).filter((key) =>
						/resume|session|history|messages|conversation|context/i.test(key)
					)
				).toEqual([]);
			}
		}),
	60_000
);
