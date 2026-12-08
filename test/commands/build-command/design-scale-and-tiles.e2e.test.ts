import { expect, test } from 'vitest';
import { designProductRules } from '../../../src/commands/development-tooling/build-command/designProductRules';
import type { DrawSession } from '../../../src/commands/development-tooling/build-command/designReferenceDrawing.types';
import { selfCheck } from '../../../src/commands/development-tooling/build-command/designSelfCheck';
import { DesignCanvasService } from '../../../src/services/planning-collaboration/design-canvas-service/DesignCanvasService';
import { loadChromium } from '../../../src/services/planning-collaboration/design-canvas-service/loadChromium';
import { withTempDir } from '../../support/temporary';

const tileNames = ['Atlas', 'Birch', 'Cedar', 'Studio Mac'];

function buildBoard(opts: {
	size: string;
	bodyPx: number;
	maxWidth?: string;
	cols: number;
	tilePadding: string;
	tileMinHeight?: string;
}) {
	const items = tileNames
		.map(
			(name) =>
				`<li class="tile"><strong>${name}</strong><p class="meta">Project · Updated Dec 7</p></li>`
		)
		.join('');
	const box = opts.maxWidth ? `max-width:${opts.maxWidth};` : 'width:100%;box-sizing:border-box;';
	const minH = opts.tileMinHeight ? `min-height:${opts.tileMinHeight};` : '';
	return (
		`<!doctype html><meta name="artboard-size" content="${opts.size}"><style>` +
		`:root{color-scheme:light;--bg:#f5f2eb;--card:#fff;--ink:#0d1a26;--muted:#5b6472;--border:#d4dae3;--primary:#1a56db;--on-primary:#fff}` +
		`:root[data-theme="dark"]{color-scheme:dark;--bg:#0d1a26;--card:#14273a;--ink:#f2f5fa;--muted:#9aa8ba;--border:#1f3144;--primary:#4d8bff;--on-primary:#0d1a26}` +
		`body{margin:0;background:var(--bg);color:var(--ink);font-family:system-ui,sans-serif;font-size:${opts.bodyPx}px}` +
		`.page{${box}padding:24px;display:flex;flex-direction:column;gap:16px}` +
		`header{display:flex;justify-content:space-between;align-items:center;gap:12px}` +
		`ul{display:grid;grid-template-columns:repeat(${opts.cols},minmax(0,1fr));gap:16px;list-style:none;margin:0;padding:0}` +
		`.tile{padding:${opts.tilePadding};${minH}border:1px solid var(--border);border-radius:12px;background:var(--card);display:flex;flex-direction:column;gap:8px;box-sizing:border-box}` +
		`.meta{margin:0;color:var(--muted);font-size:${opts.bodyPx}px}` +
		`</style><div class="page"><header><h1>Projects</h1>` +
		`<button type="button" style="background:var(--primary);color:var(--on-primary)">New project</button></header>` +
		`<ul>${items}</ul></div>`
	);
}

function makeSession(root: string): DrawSession {
	return {
		cwd: root,
		run: root,
		budget: 2,
		attempts: [],
		call: async () => ({ costUsd: 0, data: { findings: [] } })
	};
}

test('designProductRules includes desktop/tablet scale, full-width, and compact tile guidance', async () => {
	const rules = (await designProductRules(process.cwd(), { includeHubShell: false })).join('\n');
	expect(rules).toMatch(/desktop.*body text.*phone/i);
	expect(rules).toMatch(/fill.*width/i);
	expect(rules).toMatch(/flat.*bar|near-square|square/i);
});

test(
	'self-check fails desktop when body text is smaller than phone, content is boxed narrow, or tiles are wide flat bars',
	() =>
		withTempDir('design-scale-fail-', async (root) => {
			const browser = await (await loadChromium(process.cwd())).launch();
			try {
				const service = new DesignCanvasService(root);
				service.create('projects-scale', 'ProjectsPage');
				service.add('projects-scale', 'Desktop', {
					title: 'Desktop',
					html: buildBoard({
						size: '1440x900',
						bodyPx: 11,
						maxWidth: '720px',
						cols: 2,
						tilePadding: '8px 12px'
					}),
					size: { width: 1440, height: 900 }
				});
				service.add('projects-scale', 'Phone', {
					title: 'Phone',
					html: buildBoard({
						size: '390x844',
						bodyPx: 16,
						cols: 2,
						tilePadding: '14px'
					}),
					size: { width: 390, height: 844 }
				});
				const check = await selfCheck({
					session: makeSession(root),
					browser,
					service,
					root: process.cwd(),
					canvas: 'projects-scale',
					target: 'the page ProjectsPage',
					round: 0
				});
				const desktopProblems = check.problems
					.filter((p) => p.artboard === 'Desktop')
					.map((p) => p.problem)
					.join('\n');
				expect(desktopProblems).toMatch(/body text.*smaller than Phone|11px.*16px/i);
				expect(desktopProblems).toMatch(/width|inner frame/i);
				expect(desktopProblems).toMatch(/flat|near-square|aspect/i);
			} finally {
				await browser.close();
			}
		}),
	60_000
);

test(
	'self-check passes desktop and phone when desktop body text >= phone, content fills width, and tiles stay near-square',
	() =>
		withTempDir('design-scale-pass-', async (root) => {
			const browser = await (await loadChromium(process.cwd())).launch();
			try {
				const service = new DesignCanvasService(root);
				service.create('projects-scale-ok', 'ProjectsPage');
				service.add('projects-scale-ok', 'Desktop', {
					title: 'Desktop',
					html: buildBoard({
						size: '1440x900',
						bodyPx: 16,
						cols: 4,
						tilePadding: '24px',
						tileMinHeight: '140px'
					}),
					size: { width: 1440, height: 900 }
				});
				service.add('projects-scale-ok', 'Phone', {
					title: 'Phone',
					html: buildBoard({
						size: '390x844',
						bodyPx: 15,
						cols: 2,
						tilePadding: '14px'
					}),
					size: { width: 390, height: 844 }
				});
				const check = await selfCheck({
					session: makeSession(root),
					browser,
					service,
					root: process.cwd(),
					canvas: 'projects-scale-ok',
					target: 'the page ProjectsPage',
					round: 0
				});
				expect(check.problems).toEqual([]);
			} finally {
				await browser.close();
			}
		}),
	60_000
);

test(
	'self-check ignores flex action/toolbar bars and muted caption/eyebrow copy',
	() =>
		withTempDir('design-scale-toolbar-', async (root) => {
			const browser = await (await loadChromium(process.cwd())).launch();
			try {
				const toolbarBoard = (size: string) =>
					`<!doctype html><meta name="artboard-size" content="${size}"><style>` +
					`:root{color-scheme:light;--bg:#f5f2eb;--card:#fff;--ink:#0d1a26;--muted:#5b6472;--border:#d4dae3;--primary:#1a56db;--on-primary:#fff}` +
					`:root[data-theme="dark"]{color-scheme:dark;--bg:#0d1a26;--card:#14273a;--ink:#f2f5fa;--muted:#9aa8ba;--border:#1f3144;--primary:#4d8bff;--on-primary:#0d1a26}` +
					`body{margin:0;background:var(--bg);color:var(--ink);font-family:system-ui,sans-serif;font-size:14px}` +
					`.page{width:100%;box-sizing:border-box;padding:24px;display:flex;flex-direction:column;gap:16px}` +
					`.top,.actions{display:flex;align-items:center;gap:12px}` +
					`.top{justify-content:space-between}.eyebrow,.status-line{margin:0;font-size:12px;color:var(--muted)}` +
					`.btn{min-height:44px;min-width:160px;padding:0 16px;border:1px solid var(--border);border-radius:8px;background:var(--card);color:var(--ink);display:inline-flex;align-items:center;justify-content:center}` +
					`</style><div class="page"><header><h1>Reminders</h1></header>` +
					`<div class="top"><p class="eyebrow">11 in the next 14 days · 2 due now</p><span class="btn" role="button">New reminder</span></div>` +
					`<div class="actions"><button class="btn" type="button">Open chat</button><button class="btn" type="button">View agents</button></div>` +
					`<p class="status-line">Synced 2 min ago</p></div>`;
				const service = new DesignCanvasService(root);
				service.create('toolbar-scale-ok', 'ProjectsPage');
				service.add('toolbar-scale-ok', 'Desktop', {
					title: 'Desktop',
					html: toolbarBoard('1440x900'),
					size: { width: 1440, height: 900 }
				});
				service.add('toolbar-scale-ok', 'Phone', {
					title: 'Phone',
					html: toolbarBoard('390x844'),
					size: { width: 390, height: 844 }
				});
				const check = await selfCheck({
					session: makeSession(root),
					browser,
					service,
					root: process.cwd(),
					canvas: 'toolbar-scale-ok',
					target: 'the page ProjectsPage',
					round: 0
				});
				expect(check.problems).toEqual([]);
			} finally {
				await browser.close();
			}
		}),
	60_000
);
