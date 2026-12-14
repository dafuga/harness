import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'svelte/compiler';
import { describe, expect, it } from 'vitest';
import { checkComponentStaticCss } from '../src/commands/development-tooling/factory-command/uiComponentCssChecks';
import { verifyUi } from '../src/commands/development-tooling/factory-command/uiWiringSource';

const ROOT = join(import.meta.dirname, '..');

function runCss(svelte: string, opts = { isComponentKind: true, isSharedComponent: true, isShell: false }): string[] {
	const doc = parse(svelte, { modern: true });
	const issues: string[] = [];
	checkComponentStaticCss(doc.css?.content.styles ?? '', doc, opts, issues);
	return issues;
}

describe('declaration-level component CSS checks (ChiefOfStaffWidget 021612) and child action forwarding (Scheduled 021612)', () => {
	it('ignores @media/@container preludes, comments, custom props, inner margin-left:auto, and popover max-width < 600px while catching real root faults', () => {
		const validPopover = `<section class="cos-widget"><div class="cos-msg--user">Hi</div></section>
<style>
/* max-width: 1200px; height: 100vh; --hx-navy: #000; */
.cos-widget { width: 100%; max-width: 400px; --panel-height: 100vh; --max-width: 900px; }
.cos-msg--user { margin-left: auto; }
@media (max-width: 1024px) { .cos-widget { width: 100%; } }
@container (max-width: 768px) { .cos-widget { padding: 8px; } }
</style>`;
		expect(runCss(validPopover)).toEqual([]);

		// Real bad case 1: root page-level max-width >= 600px
		const badMaxW = `<section class="card">Hi</section><style>.card { width: 100%; max-width: 1200px; }</style>`;
		expect(runCss(badMaxW).some((i) => i.includes('page-level max-width (>=600px)'))).toBe(true);

		// Real bad case 2: root margin: 0 auto
		const badMargin = `<section class="card">Hi</section><style>.card { width: 100%; margin: 0 auto; }</style>`;
		expect(runCss(badMargin).some((i) => i.includes('auto margins'))).toBe(true);

		// Real bad case 3: missing root width: 100% (comment & inner child do not count)
		const badWidth = `<section class="card"><div class="inner">Hi</div></section>
<style>/* width: 100%; */ .card { padding: 12px; } .inner { width: 100%; }</style>`;
		expect(runCss(badWidth).some((i) => i.includes('root CSS must set width: 100%'))).toBe(true);

		// Real bad case 4: non-shell component sets 100vh
		const bad100vh = `<section class="card">Hi</section><style>.card { width: 100%; min-height: 100vh; }</style>`;
		expect(runCss(bad100vh).some((i) => i.includes('100vh/100dvh'))).toBe(true);
	});

	it('matrix-checks stored ChiefOfStaffWidget 021612 rounds 0, 1, 2', () => {
		const wiringPath = join(ROOT, 'output/ember/opus/builds/021612/ChiefOfStaffWidget/ui-wiring.json');
		if (!existsSync(wiringPath)) return;
		const plan = { ...JSON.parse(readFileSync(wiringPath, 'utf8')), issues: [] };
		const compPath = 'packages/reports/src/built/components/ChiefOfStaffWidget.svelte';
		const loadRound = (n: number) =>
			readFileSync(join(ROOT, `output/ember/opus/builds/021612/ChiefOfStaffWidget/rejected/${n}/${compPath}`), 'utf8');

		const r0 = verifyUi(plan, JSON.stringify({ files: [{ path: compPath, content: loadRound(0) }] }));
		expect(r0.some((i) => i.includes('redefines shared app tokens'))).toBe(true);
		expect(r0.some((i) => i.includes('page-level max-width'))).toBe(false);

		const r1 = verifyUi(plan, JSON.stringify({ files: [{ path: compPath, content: loadRound(1) }] }));
		const r2 = verifyUi(plan, JSON.stringify({ files: [{ path: compPath, content: loadRound(2) }] }));
		expect(r1.some((i) => i.includes('page-level max-width') || i.includes('auto margins') || i.includes('width: 100%'))).toBe(false);
		expect(r2.some((i) => i.includes('page-level max-width') || i.includes('auto margins') || i.includes('width: 100%'))).toBe(false);
	});

	it('matrix-checks stored Scheduled 021612 rounds 0, 1, 2 and rejects non-trivial child arrows with actionable message', () => {
		const wiringPath = join(ROOT, 'output/ember/opus/builds/021612/Scheduled/ui-wiring.json');
		if (!existsSync(wiringPath)) return;
		const plan = { ...JSON.parse(readFileSync(wiringPath, 'utf8')), issues: [] };
		const reused = new Set(['packages/reports/src/built/components/PageHeading.svelte']);
		const pagePath = 'packages/reports/src/built/pages/HubScheduledPage.svelte';
		const cardPath = 'packages/reports/src/built/components/ScheduledCard.svelte';
		const loadFiles = (n: number) => [
			{ path: pagePath, content: readFileSync(join(ROOT, `output/ember/opus/builds/021612/Scheduled/rejected/${n}/${pagePath}`), 'utf8') },
			{ path: cardPath, content: readFileSync(join(ROOT, `output/ember/opus/builds/021612/Scheduled/rejected/${n}/${cardPath}`), 'utf8') }
		];

		// Round 0 fails on raw ISO dueAt
		const r0 = verifyUi(plan, JSON.stringify({ files: loadFiles(0) }), undefined, undefined, reused);
		expect(r0.some((i) => i.includes('Raw ISO date field'))).toBe(true);

		// Round 1 passes cleanly (openChat={() => openChat(row)} on ScheduledCard is valid)
		const r1 = verifyUi(plan, JSON.stringify({ files: loadFiles(1) }), undefined, undefined, reused);
		expect(r1).toEqual([]);

		// Round 2 fails on raw ISO dueAt
		const r2 = verifyUi(plan, JSON.stringify({ files: loadFiles(2) }), undefined, undefined, reused);
		expect(r2.some((i) => i.includes('Raw ISO date field'))).toBe(true);

		// Child arrow with extra logic MUST STILL FAIL with actionable one-sentence fix
		const badFiles = loadFiles(1);
		badFiles[0] = {
			...badFiles[0],
			content: badFiles[0].content.replace(
				'openChat={() => openChat(row)}',
				'openChat={() => { console.log(row); openChat(row); }}'
			)
		};
		const bad = verifyUi(plan, JSON.stringify({ files: badFiles }), undefined, undefined, reused);
		expect(bad.length).toBeGreaterThan(0);
		expect(bad.some((i) => i.includes('pass a declared action prop directly'))).toBe(true);
	});
});
