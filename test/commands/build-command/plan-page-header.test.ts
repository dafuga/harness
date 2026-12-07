import { describe, expect, test } from 'vitest';
import {
	inspectPlanBoard,
	showArtboard
} from '../../../src/commands/development-tooling/build-command/designPlanArtboard';
import { mainStepPrompt } from '../../../src/commands/development-tooling/build-command/designPlanStagePrompts';
import { matchLayoutParts } from '../../../src/commands/development-tooling/build-command/layoutCatalog';
import { detectLayoutLandmarks } from '../../../src/commands/development-tooling/build-command/layoutParts';
import { layoutPlanFault } from '../../../src/commands/development-tooling/build-command/layoutPlanFault';

const existing = [
	{
		id: 'Sidebar',
		layoutRole: 'sidebar' as const,
		match: 'packages/hub/src/components/shared-primitives/Sidebar.svelte',
		source: 'packages/hub/src/components/shared-primitives/Sidebar.svelte'
	},
	{
		id: 'PageHeader',
		layoutRole: 'page-header' as const,
		match: 'packages/hub/src/components/shared-primitives/PageHeader.svelte',
		source: 'packages/hub/src/components/shared-primitives/PageHeader.svelte'
	}
];

/** GameSettingsPage (run-1p8cpv) desktop structure: topbar title strip inside main at y=0. */
const gameSettingsHtml = `<!doctype html><html><head><meta charset="utf-8"><meta name="artboard-size" content="1440x900">
<style>
* { box-sizing: border-box; margin: 0; }
body { width: 1440px; height: 900px; background: #f2efe3; color: #0d1a26; font: 14px/20px sans-serif; }
.shell { display: grid; grid-template-columns: 232px minmax(0, 1fr); width: 100%; height: 100%; }
.sidebar { height: 100%; padding: 16px; background: #ebe7da; border-right: 1px solid #d2d6dc; }
.main { display: flex; flex-direction: column; height: 100%; }
.topbar { display: flex; align-items: center; justify-content: space-between; height: 72px; padding: 0 32px; }
.topbar h1 { font: 600 24px/30px sans-serif; }
.chip { display: inline-flex; align-items: center; padding: 4px 10px; border-radius: 999px; background: #f3ad4124; }
.actions { display: flex; gap: 12px; padding: 6px 32px; height: 56px; }
.card { margin: 24px 32px; padding: 16px; background: #fafcfe; border: 1px solid #cfd6e0; }
.card header { height: 48px; }
</style></head><body><div class="shell">
<aside class="sidebar"><nav><a href="#home">Home</a><a href="#settings">Settings</a></nav></aside>
<main class="main">
  <header class="topbar"><h1>Game settings</h1><span class="chip">1 unsaved change</span></header>
  <div class="actions"><button type="button">Save changes</button><button type="button">Discard changes</button></div>
  <section class="card"><header class="card-head"><h2>Atlas</h2></header><p>Difficulty</p></section>
</main></div></body></html>`;

const brokenRunPlan = {
	pictures: [
		{ name: 'Game Settings Page', file: 'artboard-0.png', x: 0, y: 0, width: 1440, height: 900, sha256: 'a' },
		{ name: 'Sidebar', file: 'layout-0.png', x: 0, y: 0, width: 1440, height: 900, sha256: 'b' },
		{ name: 'Game settings header', file: 'main-0.png', x: 232, y: 0, width: 1208, height: 72, sha256: 'c' }
	],
	layout: [
		{
			id: 'Sidebar',
			layoutRole: 'sidebar' as const,
			name: 'Sidebar',
			decision: 'reuse',
			designMatch: existing[0].match,
			elementId: 'e2',
			rect: { x: 0, y: 0, width: 232, height: 900 },
			viewport: { width: 1440, height: 900 },
			artboardIndex: 0,
			image: 'layout-0.png'
		}
	],
	existingLayouts: existing,
	main: [
		{ name: 'Game Settings Page', image: 'artboard-0.png' },
		{ name: 'Game settings header', image: 'main-0.png' }
	],
	shared: [],
	data: [],
	generation: { steps: [], costUsd: 0 }
};

const brokenRunVisual = [
	{ name: 'Game Settings Page', image: 'artboard-0.png', sha256: 'a', elementIds: [], verdict: 'OK', model: 'code', reason: 'ok' },
	{ name: 'Sidebar', image: 'layout-0.png', sha256: 'b', elementIds: ['e2'], verdict: 'OK', model: 'code', reason: 'ok' },
	{ name: 'Game settings header', image: 'main-0.png', sha256: 'c', elementIds: ['e62'], verdict: 'OK', model: 'code', reason: 'ok' }
];

describe('GameSettingsPage (run-1p8cpv) PageHeader matching', () => {
	test('detects topbar title strip as PageHeader, reuses existing layout, and updates Step 2 prompt', async () => {
		const detected = await inspectPlanBoard(process.cwd(), gameSettingsHtml, async (page) => {
			await showArtboard(page, gameSettingsHtml);
			return detectLayoutLandmarks(page, {
				artboard: 'designs/game-settings-page-redraw/Desktop.html',
				artboardIndex: 0
			});
		});
		const planned = matchLayoutParts(detected, existing, 'GameSettingsPage');
		const pageHeader = planned.find((part) => part.layoutRole === 'page-header');
		expect(pageHeader).toMatchObject({
			id: 'PageHeader',
			layoutRole: 'page-header',
			decision: 'reuse',
			source: 'packages/hub/src/components/shared-primitives/PageHeader.svelte',
			rect: { x: 232, y: 0, width: 1208, height: 72 }
		});
		expect(mainStepPrompt(planned)).not.toMatch(/top-bar elements ARE ordinary page content/i);
	});

	test('rejects run-1p8cpv plan that omits PageHeader and plans Game settings header in main', () => {
		expect(layoutPlanFault(brokenRunPlan, brokenRunVisual)).toMatch(/PageHeader/i);
	});
});
