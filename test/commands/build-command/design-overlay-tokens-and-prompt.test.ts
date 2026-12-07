import type { Browser } from '@playwright/test';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import { drawLayout } from '../../../src/commands/development-tooling/build-command/designFromReferences';
import { resolveAllowedDesignTokens } from '../../../src/commands/development-tooling/build-command/designOverlaySplit';
import type { DrawSession } from '../../../src/commands/development-tooling/build-command/designReferenceDrawing.types';
import { withArtboardPage } from '../../../src/commands/development-tooling/build-command/designReferenceRender';
import { sectionPrompt } from '../../../src/commands/development-tooling/build-command/designSectionPrompts';
import {
	assembleSectionArtboard,
	extractDesignSections
} from '../../../src/commands/development-tooling/build-command/designSectionSplit';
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

function answerOverlaySplitCall(req: RecordedDesignCall) {
	if (/outline/i.test(req.prompt) && /sections/i.test(req.prompt)) {
		return {
			title: 'HubAddSessionDialog: desktop',
			pageClass: 'hub-add-session-dialog',
			sharedCss: ':root { --hx-color-primary: #4c86e6; --hx-color-primary-contrast: #0b1220; }',
			sections: [
				{ id: 'hdr', title: 'Dialog header', kind: 'header', spec: 'Title and close button.' },
				{ id: 'body', title: 'Dialog fields', kind: 'main', spec: 'Session name, Run on, Mode.' },
				{ id: 'ftr', title: 'Dialog actions', kind: 'actions', spec: 'Cancel and Start session.' }
			]
		};
	}
	if (req.prompt.includes('id: hdr')) {
		return {
			css: '.had-hdr{display:flex;justify-content:space-between;align-items:center;gap:var(--hx-space-12)}.had-close{min-width:44px;min-height:44px;border-radius:var(--hx-radius-control);border:1px solid var(--hx-color-border);background:var(--hx-color-surface-card);color:var(--hx-color-text)}',
			html: '<header class="had-hdr"><h1>Add session</h1><button type="button" class="had-close" aria-label="Close">×</button></header>'
		};
	}
	if (req.prompt.includes('id: body')) {
		return {
			css: '.had-body{display:grid;gap:var(--hx-space-16);font-size:var(--hx-type-size-sm)}.had-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--hx-space-8)}.had-opt{padding:var(--hx-space-12);border-radius:var(--hx-radius-control);border:1px solid var(--hx-color-border)}',
			html: '<div class="had-body"><div class="had-grid"><div class="had-opt">Studio Mac</div><div class="had-opt">Birch Node</div></div></div>'
		};
	}
	return {
		css: '.had-ftr{display:flex;justify-content:flex-end;gap:var(--hx-space-12)}.had-pri{min-height:44px;padding:0 var(--hx-space-16);border-radius:var(--hx-radius-control);background:var(--hx-color-primary);color:var(--hx-color-primary-contrast);border:0}',
		html: '<footer class="had-ftr"><button type="button">Cancel</button><button type="button" class="had-pri">Start session</button></footer>'
	};
}

test(
	'standalone overlay split draw defines all advertised repo tokens and blocks :root --hx-color-* clobbering (#1387)',
	() =>
		withTempDir('design-overlay-tokens-', async (root) => {
			runner.call.mockReset();
			runner.call.mockImplementation(async (_cwd: string, req: RecordedDesignCall) => ({
				model: req.model,
				costUsd: 0.01,
				data: answerOverlaySplitCall(req)
			}));
			const longBrief =
				'The request: HubAddSessionDialog modal dialog for starting an agent session.\n\n' +
				'Context notes: '.repeat(800);
			const session: DrawSession = {
				cwd: root,
				run: root,
				budget: 2,
				attempts: [],
				splitSections: true
			};
			const drawn = await drawLayout(
				{
					root: process.cwd(),
					target: 'the page HubAddSessionDialog',
					layout: 'desktop',
					pictures: [],
					brief: longBrief,
					compare: false
				},
				{ session, browser }
			);
			expect(session.attempts).toHaveLength(4);
			expect(drawn.html).toContain('--hx-radius-control');
			expect(drawn.html).not.toContain('#0b1220');
		}),
	60_000
);

test('extractDesignSections preserves inner dialog pageClass on marked .hx-overlay-scrim HTML (#1387)', () => {
	const assembled = assembleSectionArtboard(
		{ title: 'HubAddSessionDialog: desktop', pageClass: 'hub-add-session-dialog', sharedCss: '' },
		[
			{ id: 'hdr', css: '', html: '<header><h1>Add session</h1></header>' },
			{ id: 'body', css: '', html: '<div><p>Studio Mac</p></div>' }
		],
		{ size: { width: 1440, height: 900 }, hasSharedShell: false }
	);
	const extracted = extractDesignSections(assembled.html);
	expect(extracted?.pageClass).toBe('hub-add-session-dialog');
});

test('sectionPrompt preserves full Source HTML under 11,000-char cap and caps overlay choice grids at <=2 columns (#1387)', async () => {
	const allowedTokens = await resolveAllowedDesignTokens({
		root: process.cwd(),
		target: 'the page HubAddSessionDialog',
		layout: 'tablet',
		brief: '',
		pictures: [],
		compare: false
	});
	expect(allowedTokens.length).toBeGreaterThan(200);
	const filler = Array.from(
		{ length: 44 },
		(_, i) => `<div class="field-row" data-idx="${i}"><span>Project option ${i + 1}</span></div>`
	).join('\n');
	const tail =
		'<div class="mode-group" role="radiogroup"><span>Comment</span><span>Ask</span><span>Plan</span><span>Change</span></div>';
	const sourceHtml = `<div class="dialog-fields">\n${filler}\n${tail}\n</div>`;
	expect(sourceHtml.length).toBeGreaterThan(3_000);
	expect(sourceHtml.length).toBeLessThan(4_200);
	const prompt = sectionPrompt(
		{
			root: process.cwd(),
			target: 'the page HubAddSessionDialog',
			layout: 'tablet',
			brief: 'Start session modal',
			pictures: [],
			compare: false
		},
		{
			title: 'HubAddSessionDialog: tablet',
			pageClass: 'hub-add-session-dialog',
			sharedCss: '.had-row { display: flex; gap: 12px; padding: 10px; }\n'.repeat(24),
			sections: []
		},
		{
			id: 'dialog-body',
			title: 'Dialog fields',
			kind: 'main',
			spec: 'Adapt session name, Run on target picker, and Mode selector.',
			sourceHtml
		},
		{
			size: { width: 834, height: 1194 },
			allowedTokens,
			feedback: 'Keep every field and choice aligned across Desktop, Tablet, and Phone. '.repeat(12)
		}
	);
	expect(prompt.length).toBeLessThanOrEqual(11_000);
	expect(prompt).toContain(tail);
	expect(prompt).toMatch(/at most 2 columns|repeat\(2,\s*minmax\(0,\s*1fr\)\)/i);
	expect(prompt).toMatch(/literal pixels|--hx-space-6\s*=\s*6px/i);
	expect(prompt.toLowerCase()).not.toContain('outline');
});

test('overlay assembly keeps 20px dialog section gap, enables resting buttons, and lifts dark control borders (#1390)', async () => {
	const assembled = assembleSectionArtboard(
		{
			title: 'HubAddSessionDialog: desktop',
			pageClass: 'hub-add-session-dialog',
			sharedCss:
				':root{--hx-space-6:6px}.hub-add-session-dialog{display:flex;flex-direction:column;gap:var(--hx-space-6)}'
		},
		[
			{ id: 'hdr', css: '', html: '<header><h1>Add session</h1></header>' },
			{
				id: 'body',
				css: '.inp{border:1px solid var(--hx-color-border);background:var(--hx-color-surface-card);color:var(--hx-color-text)}',
				html: '<div><input class="inp" type="text"></div>'
			},
			{
				id: 'ftr',
				css: '.pri{background:var(--hx-color-primary);color:var(--hx-color-primary-contrast)}.pri:disabled{opacity:.5}',
				html: '<footer><button type="button" class="pri" disabled aria-disabled="true">Add session</button></footer>'
			}
		],
		{ size: { width: 1440, height: 900 }, hasSharedShell: false }
	);
	await withArtboardPage(
		browser,
		{ html: assembled.html, size: { width: 1440, height: 900 }, theme: 'dark' },
		async (page) => {
			const snap = await page.evaluate(() => {
				const doc = globalThis.document;
				const dlg = doc.querySelector('[role="dialog"]')!;
				const btn = doc.querySelector('button.pri') as HTMLButtonElement;
				const inp = doc.querySelector('input.inp')!;
				return {
					rowGap: globalThis.getComputedStyle(dlg).rowGap,
					disabled: btn.disabled,
					ariaDisabled: btn.getAttribute('aria-disabled'),
					borderColor: globalThis.getComputedStyle(inp).borderTopColor
				};
			});
			expect(snap.rowGap).toBe('20px');
			expect(snap.disabled).toBe(false);
			expect(snap.ariaDisabled).toBeNull();
			expect(snap.borderColor).not.toBe('rgb(31, 49, 68)');
		}
	);
});
