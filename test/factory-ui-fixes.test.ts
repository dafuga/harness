import { drawHubFixture } from './support/factories/factoryRunFixture';
import { expect, test } from 'vitest';
import { executeAiVisionReview } from '../output/built-factories/UIDesignFactory/steps/ai-vision-review/ai-vision-review';
import { executeDrawDesktopArtboard } from '../output/built-factories/UIDesignFactory/steps/draw-desktop-artboard/draw-desktop-artboard';
import { executePublishDesign } from '../output/built-factories/UIDesignFactory/steps/publish-design/publish-design';
import { executeSaveRunJson } from '../output/built-factories/UIDesignFactory/steps/save-run-json/save-run-json';

test('#1577: UIDesignFactory ai-vision-review returns non-clean report for redraw-problem-layouts', async () => {
	const result = await executeAiVisionReview(
		{
			'rendered-artboards': [{ title: 'NeedsYou Desktop', device: 'desktop' }],
			'structural-problems': ['overflow at 390px']
		},
		{
			tools: {},
			model: async () => ({
				'self-check-report': {
					status: 'failed',
					passed: false,
					clean: false,
					issues: ['overflow at 390px']
				}
			})
		}
	);
	const report = result['self-check-report'] as Record<string, unknown>;
	expect(report.passed).toBe(false);
	expect(report.issues).toEqual(['overflow at 390px']);
});

test('#1585: UIDesignFactory draw-desktop prompt uses requested page/canvas, not pricing cards', async () => {
	let capturedPrompt = '';
	await executeDrawDesktopArtboard(
		{
			'loaded-assets': { 'page-name': 'NeedsYou', 'canvas-name': 'needs-you' },
			'review-feedback': '',
			'previous-commit': 'HEAD',
			'validated-request': { 'page-name': 'NeedsYou', 'canvas-name': 'needs-you' }
		},
		{
			tools: {},
			model: async ({ prompt }) => {
				capturedPrompt = prompt;
				return {
					'desktop-artboard': 'NeedsYou desktop',
					'desktop-html': '<!doctype html><html><body><main>NeedsYou</main></body></html>'
				};
			}
		}
	);
	expect(capturedPrompt).toContain('NeedsYou');
	expect(capturedPrompt).toContain('needs-you');
	expect(capturedPrompt.toLowerCase()).not.toContain('pricing cards');
	const { boards, prompts, check } = await drawHubFixture(
		'NeedsYou',
		'<main><h1>Needs you</h1></main>'
	);
	expect.soft(check?.status).toBe('passed');
	expect(boards).toHaveLength(3);
	for (const board of boards) {
		expect.soft(board).toContain('data-brand-mark="modular-h"');
		expect.soft(board).toContain('class="hs-sidebar"');
		expect.soft(board).toContain('class="hs-tabbar"');
		expect.soft(board).toContain('Scheduled');
		expect.soft(board.includes('.hs-sidebar .hs-nav-label:only-child{position:static')).toBe(true);
		expect.soft(board).toContain('class="hh-account-name">Account</span>');
		expect.soft(board).toContain('class="hs-content design-page"');
	}
	for (const prompt of prompts) expect.soft(prompt).toContain('--hx-color-surface');
	const broken = await drawHubFixture('Tasks', '<main></main>');
	expect(broken.check?.status).toBe('failed');
});

test('#1585: UIDesignFactory save-run-json writes run.json and HTML artifacts via fs:write', async () => {
	const written: string[] = [];
	await executeSaveRunJson(
		{
			'canvas-name': 'needs-you',
			'self-check-report': { status: 'clean', passed: true, clean: true, issues: [] },
			'rendered-artboards': [{ title: 'NeedsYou Desktop', checksum: 'abc' }],
			'revised-artboards': [],
			'revised-html': '<!doctype html><html><body><main>NeedsYou</main></body></html>',
			'desktop-html': '<!doctype html><html><body><main>Desktop</main></body></html>'
		},
		{
			fs: async (_action, req) => {
				written.push(String(req.path));
				return { ok: true, path: req.path };
			}
		}
	);
	expect(written).toContain('run.json');
	expect(written).toContain('design/needs-you.html');
	expect(written).toContain('design/needs-you-desktop.html');
});

test('#1585: UIDesignFactory publish-design honors no-publish and empty revised-artboards', async () => {
	let gitCalled = false;
	const res = await executePublishDesign(
		{
			'no-publish': true,
			'run-json': {
				status: 'saved',
				'self-check-status': 'clean',
				'effective-artboards': [{ title: 'NeedsYou Desktop', width: 1440, height: 900 }]
			},
			'revised-artboards': [],
			'revised-html': '<!doctype html><html><body><main>NeedsYou</main></body></html>'
		},
		{
			git: async () => {
				gitCalled = true;
				return { commit: 'abc' };
			},
			tracker: async () => ({ ok: true })
		}
	);
	expect(gitCalled).toBe(false);
	expect(res['published-commit']).toBe('no-publish');
});
