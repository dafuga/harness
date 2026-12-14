import { test, expect } from 'vitest';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { wireStep } from '../src/commands/development-tooling/factory-command/uiWiringRun';
import { designInputs } from '../src/commands/development-tooling/factory-command/uiDesignRun';

type ModelRequest = { prompt: string; facts: Record<string, unknown> };
type StepFn = (
	input: Record<string, unknown>,
	deps: Record<string, unknown>
) => Promise<Record<string, unknown>>;

function setup(step: string, bag: Record<string, unknown>, fn: StepFn) {
	const outDir = mkdtempSync(join(tmpdir(), 'ui-design-run-'));
	const cfg = {
		root: outDir,
		mock: false,
		spec: { name: 'UIDesignFactory' },
		stepsDir: outDir,
		outDir
	} as never;
	const ctx = { bag } as never;
	const options = { uiProjectRoot: outDir } as never;
	const loaded = { fn, actions: {} } as never;
	const wired = wireStep(cfg, ctx, options, step)(loaded) as unknown as { fn: StepFn };
	return { outDir, wired };
}

function drawFn(): StepFn {
	return async (_input, deps) => {
		const reply = await (deps.model as (r: ModelRequest) => Promise<Record<string, unknown>>)({
			prompt: 'Draw the desktop artboard',
			facts: { 'loaded-assets': { brief: 'briefs/ProjectFactoryDetail.md' } }
		});
		return {
			'desktop-artboard': reply['desktop-artboard'],
			'desktop-html': reply['desktop-html']
		};
	};
}

test('design draw steps receive the user goal brief in model prompt and facts', async () => {
	const seen: ModelRequest[] = [];
	const { wired } = setup(
		'draw-desktop-artboard',
		{
			goal: 'GOAL-BRIEF-TEXT about ProjectFactoryDetail',
			'design-constraints': 'CONSTRAINT-TEXT 1440x900 content-only'
		},
		drawFn()
	);
	await wired.fn(
		{ 'page-name': 'ProjectFactoryDetail' },
		{
			model: async (request: ModelRequest) => {
				seen.push(request);
				return {
					'desktop-artboard': 'd',
					'desktop-html': '<!doctype html><html><head><title>t</title></head><body>hi</body></html>'
				};
			}
		}
	);
	expect(seen).toHaveLength(1);
	expect(seen[0].facts['user-brief']).toContain('GOAL-BRIEF-TEXT');
	expect(seen[0].facts['design-constraints']).toContain('CONSTRAINT-TEXT');
	expect(seen[0].prompt).toContain('GOAL-BRIEF-TEXT');
	expect(seen[0].prompt).toContain('CONSTRAINT-TEXT');
});

test('validated draw html is saved to --out desktop.html immediately', async () => {
	const { wired, outDir } = setup('draw-desktop-artboard', { goal: 'g' }, drawFn());
	await wired.fn(
		{},
		{
			model: async () => ({
				'desktop-artboard': 'd',
				'desktop-html': '<!doctype html><html><body>desk</body></html>'
			})
		}
	);
	const file = join(outDir, 'desktop.html');
	expect(existsSync(file)).toBe(true);
	expect(readFileSync(file, 'utf8')).toContain('desk');
});

function redrawFn(): StepFn {
	return async (_input, deps) => {
		const reply = await (deps.model as (r: ModelRequest) => Promise<Record<string, unknown>>)({
			prompt: 'Redraw',
			facts: {
				'self-check-report': {
					status: 'failed',
					issues: [{ device: 'tablet', issue: 'hero spacing' }]
				},
				'desktop-html': '<html>desk</html>',
				'tablet-html': '<html>tab</html>',
				'phone-html': '<html>phone</html>'
			}
		});
		return {
			'revised-artboards': reply['revised-artboards'],
			'revised-html': reply['revised-html']
		};
	};
}

test('redraw model reply with per-device revised-html object is normalized to the problem layout string', async () => {
	const prompts: string[] = [];
	const { wired } = setup('redraw-problem-layouts', { goal: 'g' }, redrawFn());
	const result = await wired.fn(
		{},
		{
			model: async (request: ModelRequest) => {
				prompts.push(request.prompt);
				return {
					'revised-artboards': [{ device: 'tablet', status: 'revised' }],
					'revised-html': {
						desktop: '<html>desk-new</html>',
						tablet: '<html>tab-new</html>',
						phone: '<html>phone-new</html>'
					}
				};
			}
		}
	);
	expect(result['revised-html']).toBe('<html>tab-new</html>');
	expect(prompts[0]).toContain('"revised-html"');
	expect(prompts[0]).toContain('ONE non-empty string');
});

test('redraw on a clean self-check passes existing html through instead of failing on empty revised-html', async () => {
	const cleanFn: StepFn = async (_input, deps) => {
		const reply = await (deps.model as (r: ModelRequest) => Promise<Record<string, unknown>>)({
			prompt: 'Redraw',
			facts: {
				'self-check-report': { status: 'clean', passed: true, issues: [] },
				'desktop-html': '<html>desk-orig</html>',
				'tablet-html': '<html>tab-orig</html>',
				'phone-html': '<html>phone-orig</html>'
			}
		});
		return {
			'revised-artboards': reply['revised-artboards'],
			'revised-html': reply['revised-html']
		};
	};
	const { wired } = setup('redraw-problem-layouts', { goal: 'g' }, cleanFn);
	const result = await wired.fn(
		{},
		{
			model: async () => ({ 'revised-artboards': [], 'revised-html': '' })
		}
	);
	expect(typeof result['revised-html']).toBe('string');
	expect((result['revised-html'] as string).trim().length).toBeGreaterThan(0);
	expect(result['revised-html']).toContain('desk-orig');
});

test('design request inputs carry --goal as user-brief and honor --no-publish forms', () => {
	const info = { name: 'ProjectFactoryDetail', budget: 5, item: 'item-123' };
	const fromFlag = designInputs({ goal: 'GOAL TEXT', publish: false }, {}, info);
	expect(fromFlag.goal).toBe('GOAL TEXT');
	expect(fromFlag['user-brief']).toBe('GOAL TEXT');
	expect(fromFlag['no-publish']).toBe(true);
	expect(fromFlag['page-name']).toBe('ProjectFactoryDetail');
	expect(fromFlag['tracker-item']).toBe('item-123');

	const fromInput = designInputs(
		{},
		{ goal: 'INPUT GOAL', 'no-publish': 'true', 'design-constraints': 'keep shell out' },
		info
	);
	expect(fromInput['user-brief']).toBe('INPUT GOAL');
	expect(fromInput['no-publish']).toBe(true);
	expect(fromInput['design-constraints']).toBe('keep shell out');

	const defaultNoPublish = designInputs({}, {}, info);
	expect(defaultNoPublish['no-publish']).toBe(true);
	expect(defaultNoPublish.goal).toBeUndefined();

	const explicitPublish = designInputs({ publish: true }, {}, info);
	expect(explicitPublish['no-publish']).toBe(false);
});

import {
	frameDesign,
	loadSharedShell
} from '../src/commands/development-tooling/build-command/designSharedShell';
test('Hub pages are framed content-only without hh-topbar, hs-sidebar, or hs-brand; shell and non-Hub projects stay intact', () => {
	const samplePage =
		'<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Reminders</title></head><body><main><h1>Reminders</h1></main></body></html>';
	for (const name of [
		'HubSignIn',
		'HubFeedback',
		'HubChiefOfStaff',
		'HubTasksPage',
		'HubRemindersPage',
		'HubSettingsPage',
		'Reminders',
		'Settings'
	]) {
		const skin = loadSharedShell(process.cwd(), { 'page-name': name, 'canvas-name': name });
		expect(skin?.tokens).toBeTruthy();
		expect(skin?.layout).toBeUndefined();
		const framed = frameDesign(skin!, samplePage);
		expect(framed).not.toContain('hh-topbar');
		expect(framed).not.toContain('hs-sidebar');
		expect(framed).not.toContain('hs-brand');
		expect(framed).toContain('<h1>Reminders</h1>');
	}
	const shellSkin = loadSharedShell(process.cwd(), {
		'page-name': 'HubPagesShell',
		'canvas-name': 'HubPagesShell'
	});
	expect(shellSkin?.tokens).toBeTruthy();
	expect(shellSkin?.layout).toBeUndefined();
	const shellBoard =
		'<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Shell</title></head><body><div class="shell-root"><nav>Nav</nav><main></main></div></body></html>';
	expect(frameDesign(shellSkin!, shellBoard)).toContain('<div class="shell-root">');

	const outsideHub = mkdtempSync(join(tmpdir(), 'harness-design-outside-'));
	try {
		expect(loadSharedShell(outsideHub, { 'page-name': 'HomePage' })).toBeUndefined();
	} finally {
		rmSync(outsideHub, { recursive: true, force: true });
	}
});

import { mergeInferredProposal } from '../src/commands/development-tooling/factory-command/uiWiringManifest';
test('canonicalizes discovered sample actions before validating an inferred Needs-you proposal', () => {
	const target = 'HubNeedsYouAnswerPage';
	const proposal = mergeInferredProposal(
		process.cwd(),
		{
			'validated target name': target,
			domElements: [{ tag: 'button', selector: 'button#approve', label: 'Approve sample' }]
		},
		{ bindings: [] }
	);
	const actions = proposal.bindings.filter((b) => b.kind === 'action');
	expect(actions.map((b) => b.prop)).toEqual(['submitAnswer']);
	expect(actions[0].apiRequest).toBe('POST /api/hub-home/chat');
	expect(proposal.bindings.filter((b) => b.prop === 'options')).toHaveLength(1);
	expect(proposal.bindings.filter((b) => b.prop === 'confirm')).toHaveLength(1);
});
