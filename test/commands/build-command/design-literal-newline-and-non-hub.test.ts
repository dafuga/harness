import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Browser } from '@playwright/test';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { drawSources } from '../../../src/commands/development-tooling/build-command/designDrawSources';
import {
	referenceArtboard,
	referencePrompt
} from '../../../src/commands/development-tooling/build-command/designReferenceArtboards';
import { unescapeDoubleEscaped } from '../../../src/commands/development-tooling/build-command/designSectionCss';
import { sectionDrawSchema } from '../../../src/commands/development-tooling/build-command/designSectionDraw';
import { assembleSectionArtboard } from '../../../src/commands/development-tooling/build-command/designSectionSplit';
import { selfCheck } from '../../../src/commands/development-tooling/build-command/designSelfCheck';
import { DesignCanvasService } from '../../../src/services/planning-collaboration/design-canvas-service/DesignCanvasService';
import { loadChromium } from '../../../src/services/planning-collaboration/design-canvas-service/loadChromium';
import { withTempDir } from '../../support/temporary';

let browser: Browser;

beforeAll(async () => {
	browser = await (await loadChromium(process.cwd())).launch();
}, 60_000);

afterAll(async () => {
	await browser?.close();
});

test('unescapeDoubleEscaped and section assembly strip literal \\n escapes even with unescaped quotes or mixed real newlines', () => {
	const htmlWithQuotes =
		'<div class="card">\\n  <header class="top">\\n    <h1>Game Mechanics</h1>\\n  </header>\\n</div>\\n';
	const htmlMixedNewlines = '<section class="panel">\n  <p>Gravity curve</p>\\n</section>\\n';
	const cssWithQuotes = '.panel {\\n  font-family: "Inter", sans-serif;\\n  padding: 16px;\\n}';

	expect(unescapeDoubleEscaped(htmlWithQuotes)).not.toContain('\\n');
	expect(unescapeDoubleEscaped(htmlMixedNewlines)).not.toContain('\\n');
	expect(unescapeDoubleEscaped(cssWithQuotes)).not.toContain('\\n');

	const parsedSection = sectionDrawSchema.parse({ css: cssWithQuotes, html: htmlWithQuotes });
	expect(parsedSection.html).not.toContain('\\n');
	expect(parsedSection.css).not.toContain('\\n');

	const parsedBoard = referenceArtboard.parse({
		title: 'GameMechanicsPage: desktop',
		html: `<!doctype html><style>${cssWithQuotes}</style>${htmlWithQuotes}`
	});
	expect(parsedBoard.html).not.toContain('\\n');

	const assembled = assembleSectionArtboard(
		{ title: 'GameMechanicsPage: desktop', pageClass: 'gm-page', sharedCss: cssWithQuotes },
		[{ id: 'mechanics', css: '', html: htmlMixedNewlines }],
		{ size: { width: 1440, height: 900 }, hasSharedShell: false }
	);
	expect(assembled.html).not.toContain('\\n');
	expect(assembled.html).toContain('Gravity curve');

	const preservedCss = `.note::before { content: '\\2022'; } .note::after { content: "\\n"; }`;
	expect(unescapeDoubleEscaped(preservedCss)).toContain('content: "\\n"');
	expect(unescapeDoubleEscaped('<p class="note">Use \\n for newline</p>')).toContain(
		'Use \\n for newline'
	);
});

function standaloneGameBoard(w: number, h: number) {
	const css = `:root{color-scheme:light;--bg:#f5f2e8;--sf:#ffffff;--tx:#14202b;--bd:#d0d7de}
:root[data-theme="dark"]{color-scheme:dark;--bg:#0d1a26;--sf:#132333;--tx:#f2f5fa;--bd:#23364a}
*{box-sizing:border-box;margin:0}body{width:${w}px;height:${h}px;background:var(--bg);color:var(--tx);font:14px/1.4 system-ui;padding:24px}
.grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin-top:16px}
.tile{background:var(--sf);border:1px solid var(--bd);border-radius:10px;padding:14px}`;
	return `<!doctype html><html><head><meta charset="utf-8"><meta name="artboard-size" content="${w}x${h}"><style>${css}</style></head><body><main><h1>Game Mechanics</h1><div class="grid"><div class="tile"><h2>Jump arc</h2><p>Variable apex timing</p></div><div class="tile"><h2>Dash</h2><p>Short cooldown burst</p></div></div></main></body></html>`;
}

function seedGameMechanicsCanvas(root: string) {
	const service = new DesignCanvasService(root);
	service.create('gm-canvas', 'GameMechanicsPage');
	const boards = [
		{ name: 'Desktop', width: 1440, height: 900 },
		{ name: 'Tablet', width: 834, height: 1194 },
		{ name: 'Phone', width: 390, height: 844 }
	];
	for (const { name, width, height } of boards) {
		service.add('gm-canvas', name, {
			title: name,
			html: standaloneGameBoard(width, height),
			size: { width, height }
		});
	}
	return service;
}

test(
	'selfCheck review prompt omits Hub sidebar and phone bottom tab bar rules for non-Hub pages like GameMechanicsPage',
	() =>
		withTempDir('sc-non-hub-game-', async (root) => {
			const run = join(root, 'run');
			mkdirSync(run, { recursive: true });
			const service = seedGameMechanicsCanvas(root);
			const reviewPrompts: string[] = [];
			const check = await selfCheck({
				browser,
				service,
				root: process.cwd(),
				canvas: 'gm-canvas',
				target: 'the page GameMechanicsPage',
				round: 0,
				hasReferences: false,
				session: {
					cwd: root,
					run,
					budget: 1,
					attempts: [],
					call: async (_cwd, { prompt }) => {
						reviewPrompts.push(prompt);
						return { costUsd: 0, data: { findings: [] } };
					}
				}
			});
			expect(check.problems).toEqual([]);
			expect(reviewPrompts.length).toBeGreaterThan(0);
			for (const prompt of reviewPrompts) {
				expect(prompt).not.toMatch(/app-shell drift from the shared Harness Hub shell/i);
				expect(prompt).not.toMatch(/Use the ONE shared Harness Hub layout/i);
				expect(prompt).toMatch(/do not require the Harness Hub sidebar/i);
			}
		}),
	60_000
);

test(
	'draw prompts and drawSources omit Hub shell and phone bottom tab bar rules for GameMechanicsPage',
	() =>
		withTempDir('sc-non-hub-draw-', async (root) => {
			const phoneDrawPrompt = await referencePrompt(
				process.cwd(),
				'the page GameMechanicsPage',
				[],
				{
					layout: 'phone',
					size: { width: 390, height: 844 },
					brief: 'Game mechanics controls'
				}
			);
			expect(phoneDrawPrompt).not.toMatch(/a bottom tab bar/i);

			const sources = await drawSources(
				{
					root: process.cwd(),
					name: 'GameMechanicsPage',
					options: { goal: 'Game mechanics editor' },
					call: async () => '{}'
				},
				browser,
				root
			);
			expect(sources.sharedShell).toBeUndefined();
			expect(sources.brief).not.toMatch(/Use the ONE shared Harness Hub layout/i);
		}),
	60_000
);
