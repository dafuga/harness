import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Browser } from '@playwright/test';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import { drawLayout } from '../../../src/commands/development-tooling/build-command/designFromReferences';
import { matchFailingSectionIds } from '../../../src/commands/development-tooling/build-command/designSectionSplit';
import { findHeaderMeta } from '../../../src/commands/development-tooling/build-command/designSelfCheckHeader';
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

test('split desktop draw forbids form/link/frame/object/base in section prompt and retries only the offending section', () =>
	withTempDir('design-split-forbidden-tag-', async (root) => {
		const calls: RecordedDesignCall[] = [];
		let pickerCalls = 0;
		runner.call.mockReset();
		runner.call.mockImplementation(async (_cwd: string, req: RecordedDesignCall) => {
			calls.push(req);
			if (req.prompt.includes('Agent & host selection')) {
				pickerCalls += 1;
				if (pickerCalls === 1) {
					return {
						model: req.model,
						costUsd: 0.01,
						data: {
							css: '.had-search{display:flex;flex-direction:column;gap:8px}',
							html: '<form role="search" class="had-search"><input type="search" placeholder="Filter hosts"><p>Studio Mac ready · Atlas Node ready</p></form>'
						}
					};
				}
				return {
					model: req.model,
					costUsd: 0.01,
					data: {
						css: '.had-search{display:flex;flex-direction:column;gap:8px}',
						html: '<div role="search" class="had-search"><input type="search" placeholder="Filter hosts"><p>Studio Mac ready · Atlas Node ready</p></div>'
					}
				};
			}
			return { model: req.model, costUsd: 0.01, data: answerDesktopSplitCall(req) };
		});
		const longSpec =
			'The request: ProjectOverviewPage desktop view with search.\n' +
			Array.from({ length: 24 }, (_, i) => `- Requirement ${i + 1}: keep layout crisp and well-spaced across sections.`).join('\n');
		const session: DrawSession = { cwd: root, run: root, budget: 2, attempts: [] };
		const drawn = await drawLayout(
			{ root: process.cwd(), target: 'the page ProjectOverviewPage', layout: 'desktop', pictures: [], brief: longSpec, compare: false },
			{ session, browser }
		);
		expect(session.attempts.map((a) => a.part)).toEqual(['outline', 'section-0', 'section-1', 'section-1', 'section-2']);
		const sectionPrompts = calls.slice(1).map((c) => c.prompt);
		for (const p of sectionPrompts) {
			expect(p).toMatch(/<form>.*<link>.*<frame>.*<object>.*<base>/i);
			expect(p).toContain('<div role="search">');
		}
		const retryPrompt = calls[3].prompt;
		expect(retryPrompt).toContain('<form>');
		expect(retryPrompt).toContain('<div role="search">');
		expect(drawn.html).toContain('<div role="search"');
		expect(drawn.html).not.toContain('<form');
	}), 60_000);

test('matchFailingSectionIds isolates only sections with forbidden tags and findHeaderMeta trims whitespace in button labels', async () => {
	const sections = [
		{ id: 'header', css: '', html: '<header><h1>Catalog</h1></header>' },
		{ id: 'search', css: '', html: '<form role="search"><input type="search"></form>' },
		{ id: 'styles', css: '', html: '<link rel="stylesheet" href="x.css"><div>Body</div>' },
		{ id: 'footer', css: '', html: '<footer><p>Ready</p></footer>' }
	];
	expect(
		matchFailingSectionIds(sections, 'desktop artboard: The artboard uses link, frame, object, base or form.')
	).toEqual(['search', 'styles']);

	const page = await browser.newPage();
	try {
		await page.setContent(
			'<main><h1>Connect a phone</h1><button>\n  \n  Copy code\n</button><button>\\n \\n Done\\n</button></main>'
		);
		const meta = await findHeaderMeta(page);
		expect(meta.actions).toEqual(['Copy code', 'Done']);
	} finally {
		await page.close();
	}
}, 60_000);

test('split section draw unescapes double-escaped model css and html before rendering', () =>
	withTempDir('design-split-double-escaped-', async (root) => {
		const shell = await loadSharedShell(process.cwd());
		const desktopHtml = largeEntityDesktopHtml();
		runner.call.mockReset();
		runner.call.mockImplementation(async (_cwd: string, req: RecordedDesignCall) => {
			const ans = answerPhoneSplitCall(req) as { css: string; html: string };
			const encoded = {
				css: JSON.stringify(ans.css).slice(1, -1),
				html: JSON.stringify(ans.html).slice(1, -1) + '\n'
			};
			return { model: req.model, costUsd: 0.01, data: encoded };
		});
		const phoneBrief =
			'The request: The EntityPage page.\n\nKeep the content, colour tokens and type of this desktop artboard:\n\n' +
			desktopHtml;
		const session: DrawSession = { cwd: root, run: root, budget: 2, attempts: [] };
		const drawn = await drawLayout(
			{
				root: process.cwd(),
				target: 'the page EntityPage',
				layout: 'phone',
				pictures: [],
				brief: phoneBrief,
				compare: false,
				sharedShell: shell
			},
			{ session, browser }
		);
		expect(drawn.html).not.toContain('\\"');
		expect(drawn.html).not.toContain('>\\n');
		expect(drawn.html).toContain('Entity: BuildCommand');
	}), 60_000);
