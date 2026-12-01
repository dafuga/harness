import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { runContractTester } from '../scripts/contract-tester';
import { createBrowserRowHost } from '../scripts/contract-tester/browserRowHost';
import type { BrowserRowSpec } from '../scripts/contract-tester/browserRowTypes';
import {
	hasClass,
	nodeText,
	parseHtml,
	queryAll,
	queryOne
} from '../scripts/contract-tester/htmlQuery';
import { checkPlainNodeRenderRow, createSsrHost } from '../scripts/contract-tester/nodeRenderCheck';
import {
	formatShadowTable,
	parseUnitFilter,
	runShadowRouter
} from '../scripts/contract-tester/shadowRouter';

const root = fileURLToPath(new URL('../', import.meta.url));

test('htmlQuery helpers parse tags, attributes, classes, and text accurately', () => {
	const tree = parseHtml(
		'<div class="card active"><label class="report-select-label" for="s1">Sort</label><select id="s1" disabled></select></div>'
	);
	const label = queryOne(tree, 'label');
	expect(label).not.toBeNull();
	expect(label!.attrs.for).toBe('s1');
	expect(nodeText(label!)).toBe('Sort');
	expect(hasClass(queryOne(tree, 'div')!, 'active')).toBe(true);
	expect(queryAll(tree, '.report-select-label')).toHaveLength(1);
});

test('plain Node SSR check proves a matching row and refuses a mismatched assertion', async () => {
	const host = createSsrHost(root);
	try {
		const selectSrc = resolve(
			root,
			'packages/reports/src/components/shared-primitives/Select.svelte'
		);
		const matchingRow = {
			caseId: 'label-rendered',
			kind: 'state',
			arrange: "label 'Sort'; title 'Sort items'",
			call: "render Select with props {label:'Sort', title:'Sort items'}",
			assert: "select title attribute is 'Sort items'",
			evidence: { lane: 'node' as const }
		};
		const proven = await checkPlainNodeRenderRow(
			'reports.component.select',
			matchingRow,
			selectSrc,
			host
		);
		expect(proven?.verdict).toBe('proven');

		const wrongRow = {
			...matchingRow,
			caseId: 'label-wrong-title',
			assert: "select title attribute is 'Wrong title'"
		};
		const refused = await checkPlainNodeRenderRow(
			'reports.component.select',
			wrongRow,
			selectSrc,
			host
		);
		expect(refused?.verdict).toBe('refused');
		expect(refused?.stage).toBe('assertion');
	} finally {
		await host.close();
	}
});

test('shadow router runs end-to-end via API and CLI --shadow flag', async () => {
	const dir = mkdtempSync(join(tmpdir(), 'efbk7s-shadow-'));
	try {
		const taskDoc = {
			module: 'desktop.model.run-context-types',
			instructions:
				'Locked contract:\n' +
				JSON.stringify({
					exampleTests: [
						{
							caseId: 'phase-word',
							kind: 'state',
							arrange: "event = {runId:'r1',kind:'status',phase:'saving',detail:'d'}",
							call: 'read status event phase',
							assert: "event.phase is 'saving'",
							evidence: { lane: 'node' }
						}
					]
				})
		};
		writeFileSync(join(dir, 'run-context.json'), JSON.stringify(taskDoc));
		const summaries = await runShadowRouter(
			root,
			dir,
			parseUnitFilter('desktop.model.run-context-types')
		);
		expect(summaries).toHaveLength(1);
		expect(summaries[0].proven).toBe(1);
		expect(formatShadowTable(summaries)).toContain('desktop.model.run-context-types');

		const exitCode = await runContractTester([
			'--experimental',
			'--shadow',
			dir,
			'--units',
			'desktop.model.run-context-types',
			'--format',
			'table'
		]);
		expect(exitCode).toBe(0);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test('browser row host proves structured user actions with screenshot and refuses wrong modules', async () => {
	const shotsDir = mkdtempSync(join(tmpdir(), 'efbk7s-shots-'));
	const host = createBrowserRowHost(root, shotsDir);
	try {
		const spec: BrowserRowSpec = {
			pkgDir: 'packages/reports',
			componentFile: 'packages/reports/src/components/shared-primitives/Select.svelte',
			props: { label: 'Sort', value: '' },
			bindings: ['value'],
			snippets: {
				children:
					'<option value="">None</option><option value="a">A</option><option value="b">B</option>'
			},
			actions: [{ kind: 'selectOption', target: { role: 'combobox', name: 'Sort' }, value: 'b' }],
			checks: [{ kind: 'bound', name: 'value', equals: 'b' }]
		};
		const proven = await host.runRow('reports.component.select', 'choose-option', spec);
		expect(proven.verdict).toBe('proven');
		expect(proven.screenshotPath).toBeDefined();
		expect(existsSync(proven.screenshotPath!)).toBe(true);

		const wrongAssertion = await host.runRow('reports.component.select', 'choose-wrong', {
			...spec,
			checks: [{ kind: 'bound', name: 'value', equals: 'a' }]
		});
		expect(wrongAssertion.verdict).toBe('refused');
		expect(wrongAssertion.stage).toBe('assertion');

		const wrongModule = await host.runRow('reports.component.select', 'wrong-module', {
			...spec,
			componentFile: 'packages/reports/src/components/shared-primitives/ComparePanes.svelte'
		});
		expect(wrongModule.verdict).toBe('refused');

		const callbackSpec: BrowserRowSpec = {
			pkgDir: 'packages/reports',
			componentFile:
				'packages/reports/src/components/explorer-ui/harness-navbar/HarnessNavbar.svelte',
			callbacks: ['onroute'],
			returns: { href: '/explorer/target' },
			props: {
				base: '/explorer',
				repository: 'harness',
				scope: {
					location: { branch: 'main', category: 'overview' },
					branch: 'main',
					tip: 'aaa1111',
					commit: 'aaa1111',
					atTip: true,
					mode: 'current'
				},
				index: {
					defaultBranch: 'main',
					branches: [{ name: 'main', head: 'aaa1111' }],
					revisions: [
						{
							commit: 'aaa1111',
							short: 'aaa1111',
							branches: ['main'],
							at: '2026-12-01',
							summary: 'x'
						}
					]
				},
				commits: [
					{
						commit: 'aaa1111',
						short: 'aaa1111',
						branches: ['main'],
						at: '2026-12-01',
						summary: 'x'
					}
				]
			},
			actions: [{ kind: 'click', target: { role: 'link', name: 'Harness' } }],
			checks: [{ kind: 'callCount', name: 'onroute', equals: 1 }]
		};
		const cbOk = await host.runRow(
			'reports.component.harness-harness-navbar',
			'cb-ok',
			callbackSpec
		);
		expect(cbOk.verdict).toBe('proven');
		const cbWrong = await host.runRow('reports.component.harness-harness-navbar', 'cb-wrong', {
			...callbackSpec,
			checks: [{ kind: 'callCount', name: 'onroute', equals: 0 }]
		});
		expect(cbWrong.verdict).toBe('refused');
		expect(cbWrong.stage).toBe('assertion');
	} finally {
		await host.close();
		rmSync(shotsDir, { recursive: true, force: true });
	}
}, 20_000);
