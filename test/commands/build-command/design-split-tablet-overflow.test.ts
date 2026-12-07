import type { Browser } from '@playwright/test';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import { drawSources } from '../../../src/commands/development-tooling/build-command/designDrawSources';
import { drawLayout } from '../../../src/commands/development-tooling/build-command/designFromReferences';
import { assembleSectionArtboard } from '../../../src/commands/development-tooling/build-command/designSectionSplit';
import { loadSharedShell } from '../../../src/commands/development-tooling/build-command/designSharedShell';
import type { DrawSession } from '../../../src/commands/development-tooling/build-command/designReferenceDrawing.types';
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

function standaloneModalDesktopHtml(): string {
	const rows = Array.from(
		{ length: 18 },
		(_, i) =>
			`<div class="mp-row" data-model="m-${i}"><span>Model ${i + 1}</span>` +
			`<span class="mp-meta">Balanced latency · context 200k</span></div>`
	).join('\n');
	return (
		'<!doctype html><meta name="artboard-size" content="1440x900"><style>\n' +
		':root { color-scheme: light; --hx-canvas: #eef0f3; --hx-surface: #ffffff; --hx-text: #14171c; --hx-text-muted: #5d6470; --hx-border: #d9dde3; }\n' +
		':root[data-theme="dark"] { color-scheme: dark; --hx-canvas: #0d0f12; --hx-surface: #16191e; --hx-text: #e8ebf0; --hx-text-muted: #9aa3b2; --hx-border: #2a2f38; }\n' +
		'*, *::before, *::after { box-sizing: border-box; }\n' +
		'html, body { margin: 0; background: var(--hx-canvas); color: var(--hx-text); font: 14px/1.5 system-ui, sans-serif; }\n' +
		'.hx-page { position: relative; width: 1440px; height: 900px; overflow: hidden; background: var(--hx-canvas); }\n' +
		'@media (max-width: 480px) { .hx-page { width: 100%; height: auto; min-height: 100vh; overflow-x: hidden; } }\n' +
		'#dialog-shell .hx-modal { width: 960px; margin: 40px auto; background: var(--hx-surface); border: 1px solid var(--hx-border); border-radius: 12px; padding: 24px; }\n' +
		'</style>\n<div class="hx-page hx-model-picker-dialog">\n' +
		'<!-- harness-section:start:dialog-shell -->\n' +
		'<section id="dialog-shell"><div class="hx-modal" role="dialog" aria-modal="true"><h2>Choose a model</h2><button type="button" aria-label="Close">Close</button></div></section>\n' +
		'<!-- harness-section:end:dialog-shell -->\n' +
		'<!-- harness-section:start:model-list -->\n' +
		`<section id="model-list" aria-label="Models"><h3>Models</h3>${rows}</section>\n` +
		'<!-- harness-section:end:model-list -->\n' +
		'<!-- harness-section:start:sync-status -->\n' +
		'<section id="sync-status" aria-label="Sync status"><p>Synced 3 min ago</p></section>\n' +
		'<!-- harness-section:end:sync-status -->\n</div>'
	);
}

function answerTabletModalSplitCall(req: RecordedDesignCall) {
	if (req.prompt.includes('id: dialog-shell')) {
		return {
			css: '#dialog-shell{width:100%;max-width:834px;padding:24px}#dialog-shell .hx-modal{width:min(600px,100%);margin:0 auto;padding:20px;background:var(--hx-surface);border:1px solid var(--hx-border);border-radius:12px}',
			html: '<section id="dialog-shell"><div class="hx-modal" role="dialog" aria-modal="true"><h2>Choose a model</h2><button type="button" aria-label="Close">Close</button></div></section>'
		};
	}
	if (req.prompt.includes('id: model-list')) {
		return {
			css: '#model-list{width:100%;max-width:834px;padding:0 24px 16px;display:flex;flex-direction:column;gap:8px}.mp-row{display:flex;justify-content:space-between;padding:12px;border:1px solid var(--hx-border);border-radius:8px;background:var(--hx-surface)}',
			html: '<section id="model-list" aria-label="Models"><h3>Models</h3><div class="mp-row"><span>Model 1</span><span>Balanced latency</span></div><div class="mp-row"><span>Model 2</span><span>Fast reasoning</span></div></section>'
		};
	}
	return {
		css: '#sync-status{width:100%;max-width:834px;padding:0 24px 24px;color:var(--hx-text-muted)}',
		html: '<section id="sync-status" aria-label="Sync status"><p>Synced 3 min ago</p></section>'
	};
}

test(
	'standalone modal tablet draw adapts desktop sharedCss so 1440px desktop width does not overflow the 834px artboard',
	() =>
		withTempDir('design-split-tablet-modal-', async (root) => {
			const desktopHtml = standaloneModalDesktopHtml();
			expect(desktopHtml.length).toBeGreaterThan(3_500);
			const calls: RecordedDesignCall[] = [];
			runner.call.mockReset();
			runner.call.mockImplementation(async (_cwd: string, req: RecordedDesignCall) => {
				calls.push(req);
				return { model: req.model, costUsd: 0.01, data: answerTabletModalSplitCall(req) };
			});
			const tabletBrief =
				'The request: The ModelPickerDialog page.\n\nKeep the content, colour tokens, type, full-height sidebar and top-bar status chips of this desktop artboard:\n\n' +
				desktopHtml;
			const session: DrawSession = { cwd: root, run: root, budget: 2, attempts: [] };
			const drawn = await drawLayout(
				{
					root: process.cwd(),
					target: 'the page ModelPickerDialog',
					layout: 'tablet',
					pictures: [],
					brief: tabletBrief,
					compare: false
				},
				{ session, browser }
			);
			expect(session.attempts).toHaveLength(3);
			for (const call of calls) expect(call.prompt).not.toContain('width: 1440px');
			expect(drawn.html).toContain('Choose a model');
			expect(drawn.html).toContain('Synced 3 min ago');
			expect(drawn.html).not.toMatch(/\bwidth\s*:\s*1440px\b/);
			expect(drawn.html).not.toMatch(/\bwidth\s*:\s*960px\b/);
		}),
	60_000
);

test('assembleSectionArtboard clamps oversized sharedCss widths for narrow sizes while keeping media queries', () => {
	const sharedCss =
		':root { --hx-canvas: #eef0f3; }\n' +
		'.hx-page { position: relative; width: 1440px; min-width: 1440px; height: 900px; }\n' +
		'@media (min-width: 1024px) { .hx-page { padding: 24px; } }';
	const sections = [
		{
			id: 'dialog-shell',
			css: '#dialog-shell { width: 100%; }',
			html: '<section id="dialog-shell"><h2>Filter</h2></section>'
		}
	];
	const desktop = assembleSectionArtboard(
		{ title: 'FilterDialog: desktop', pageClass: 'hx-page', sharedCss },
		sections,
		{ size: { width: 1440, height: 900 }, hasSharedShell: false }
	);
	expect(desktop.html).toContain('width: 1440px');

	const tablet = assembleSectionArtboard(
		{ title: 'FilterDialog: tablet', pageClass: 'hx-page', sharedCss },
		sections,
		{ size: { width: 834, height: 1194 }, hasSharedShell: false }
	);
	expect(tablet.html).not.toMatch(/(?<!max-)\bwidth\s*:\s*1440px\b/);
	expect(tablet.html).not.toMatch(/\bmin-width\s*:\s*1440px\b/);
	expect(tablet.html).toContain('@media (min-width: 1024px)');
	expect(tablet.html).toContain('min-height: 1194px');
});

function answerVaultOutlineOrSection(req: RecordedDesignCall) {
	if (/outline/i.test(req.prompt) && /sections/i.test(req.prompt)) {
		return {
			title: 'VaultEntriesPage: desktop',
			pageClass: 've-page',
			sharedCss: '.ve-page{padding:24px;background:var(--hx-color-surface)}',
			sections: [
				{ id: 'actions', title: 'Actions', kind: 'actions', spec: 'Header and Add entry button' },
				{ id: 'entries', title: 'Entries grid', kind: 'list', spec: '2-col compact tiles' },
				{ id: 'entry-modal', title: 'Add entry Modal', kind: 'dialog', spec: 'Inline modal form' }
			]
		};
	}
	if (req.prompt.includes('id: actions'))
		return {
			css: '.ve-hd{display:flex;gap:12px}',
			html: '<header class="ve-hd"><h1>Vault entries</h1><button type="button">Add entry</button></header>'
		};
	if (req.prompt.includes('id: entry-modal'))
		return { css: '', html: '<section class="ve-modal"><h2>Add entry Modal</h2></section>' };
	return {
		css: '.ve-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:12px}.ve-tile{padding:12px;border:1px solid var(--hx-color-border);border-radius:10px;background:var(--hx-color-surface-card)}',
		html: '<section class="ve-grid"><article class="ve-tile"><strong>Atlas SSH</strong><p>Login</p></article><article class="ve-tile"><strong>Birch API</strong><p>Secret key</p></article></section>'
	};
}

test(
	'split overview draw retains designProductRules, strips inline dialog sections, and locks page wrapper canvas background',
	() =>
		withTempDir('design-split-overview-rules-', async (root) => {
			const shell = await loadSharedShell(process.cwd());
			const sources = await drawSources(
				{ root: process.cwd(), name: 'VaultEntriesPage', options: {}, call: async () => '{}' },
				browser,
				root
			);
			const calls: RecordedDesignCall[] = [];
			runner.call.mockReset();
			runner.call.mockImplementation(async (_cwd: string, req: RecordedDesignCall) => {
				calls.push(req);
				return { model: req.model, costUsd: 0.01, data: answerVaultOutlineOrSection(req) };
			});
			const session: DrawSession = { cwd: root, run: root, budget: 2, attempts: [] };
			const drawn = await drawLayout(
				{
					root: process.cwd(),
					target: 'the page VaultEntriesPage',
					layout: 'desktop',
					pictures: [],
					brief: sources.brief,
					compare: false,
					sharedShell: shell
				},
				{ session, browser }
			);
			expect(calls[0].prompt).toContain('Secure notes');
			expect(session.attempts.map((a) => a.part)).toEqual(['outline', 'section-0', 'section-1']);
			expect(drawn.html).not.toContain('Add entry Modal');
			expect(drawn.html).toContain('.hub-shell-content > :not(.card)');
		}),
	60_000
);
