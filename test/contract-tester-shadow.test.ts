import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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
import { detectLaneFault } from '../scripts/contract-tester/laneFaults';
import { checkPlainNodeRenderRow, createSsrHost } from '../scripts/contract-tester/nodeRenderCheck';
import {
	formatShadowTable,
	parseUnitFilter,
	runShadowRouter
} from '../scripts/contract-tester/shadowRouter';
import type { LockedRow } from '../scripts/contract-tester/shadowTypes';
import { runContextCheck } from './contract-tester-type-rows.cases';

const root = fileURLToPath(new URL('../', import.meta.url));

function selectChoiceSpec(): BrowserRowSpec {
	return {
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
}

function selectSsrRow(values: unknown[]): LockedRow {
	return {
		caseId: 'label-rendered',
		kind: 'state',
		arrange: 'Select with label Sort and title Sort items',
		call: 'render Select',
		assert: 'select title attribute is Sort items',
		evidence: { lane: 'node', values },
		ssr: {
			pkgDir: 'packages/reports',
			componentFile: 'packages/reports/src/components/shared-primitives/Select.svelte',
			props: { label: 'Sort', title: 'Sort items' },
			snippets: { children: '<option value="">None</option>' },
			checks: [{ kind: 'attr', selector: 'select', name: 'title', equals: 'Sort items' }]
		}
	};
}

function typeOnlyTaskDoc() {
	const base = {
		kind: 'state',
		arrange: "event = {runId:'r1',kind:'status',phase:'saving',detail:'d'}",
		call: 'read status event phase',
		assert: "event.phase is 'saving'"
	};
	return {
		module: 'desktop.model.run-context-types',
		instructions:
			'Locked contract:\n' +
			JSON.stringify({
				exampleTests: [
					{
						...base,
						caseId: 'phase-word',
						typeCheck: runContextCheck('RunEvent'),
						evidence: { lane: 'node', values: ['saving'] }
					},
					{
						...base,
						caseId: 'wrong-type',
						typeCheck: runContextCheck('NonExistentType'),
						evidence: { lane: 'node', values: ['saving'] }
					},
					{ ...base, caseId: 'missing-subject', evidence: { lane: 'node' } }
				]
			})
	};
}

test('htmlQuery helpers parse tags, attributes, classes, and text accurately', () => {
	const tree = parseHtml(
		'<div class="card active"><label class="report-select-label" for="s1">Sort</label><select id="s1" disabled></select></div>'
	);
	const label = queryOne(tree, 'label');
	expect(label?.attrs.for).toBe('s1');
	expect(nodeText(label!)).toBe('Sort');
	expect(hasClass(queryOne(tree, 'div')!, 'active')).toBe(true);
	expect(queryAll(tree, '.report-select-label')).toHaveLength(1);
});

test('structured SSR check verifies exact locked values and refuses mismatches or empty checks', async () => {
	const host = createSsrHost(root);
	try {
		const row = selectSsrRow(['Sort items']);
		expect((await checkPlainNodeRenderRow('reports.component.select', row, host))?.verdict).toBe(
			'proven'
		);
		const wrong = await checkPlainNodeRenderRow(
			'reports.component.select',
			selectSsrRow(['Wrong']),
			host
		);
		expect(wrong?.verdict).toBe('refused');
		expect(wrong?.stage).toBe('assertion');
		const empty = await checkPlainNodeRenderRow(
			'reports.component.select',
			{ ...row, ssr: { ...row.ssr!, checks: [] } },
			host
		);
		expect(empty?.verdict).toBe('not-expressible');
		const prose = await checkPlainNodeRenderRow(
			'reports.component.select',
			{
				caseId: 'prose',
				kind: 'state',
				arrange: '',
				call: 'click',
				assert: 'rejects',
				evidence: { lane: 'node' }
			},
			host
		);
		expect(prose).toBeNull();
	} finally {
		await host.close();
	}
});

test('laneFaults ignores prose keywords and only flags structural lane contradictions', () => {
	const prose = detectLaneFault('reports.component.select', {
		caseId: 'prose-click',
		kind: 'state',
		arrange: 'rejects load',
		call: 'click focus input',
		assert: 'shows text',
		evidence: { lane: 'node' }
	});
	expect(prose).toBeNull();
	const structural = detectLaneFault('reports.component.select', {
		caseId: 'bad-lane',
		kind: 'state',
		arrange: '',
		call: '',
		assert: '',
		evidence: { lane: 'node' },
		browser: selectChoiceSpec()
	});
	expect(structural?.verdict).toBe('contract-defect');
});

test('shadow router checks exact locked values for type-only modules and leaves prose-only rows not-expressible', async () => {
	const dir = mkdtempSync(join(tmpdir(), 'efbk7s-shadow-'));
	try {
		writeFileSync(join(dir, 'run-context.json'), JSON.stringify(typeOnlyTaskDoc()));
		const summaries = await runShadowRouter(
			root,
			dir,
			parseUnitFilter('desktop.model.run-context-types')
		);
		expect(summaries[0].proven).toBe(1);
		expect(summaries[0].refused).toBe(1);
		expect(summaries[0].notExpressible).toBe(1);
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
		expect(exitCode).toBe(1);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}, 20_000);

test('browser host enforces exact locked values, rejects empty/incomplete checks, and checks throws', async () => {
	const shotsDir = mkdtempSync(join(tmpdir(), 'efbk7s-shots-'));
	const host = createBrowserRowHost(root, shotsDir);
	try {
		const unit = 'reports.component.select';
		const spec = selectChoiceSpec();
		const proven = await host.runRow(unit, 'choose-option', spec, {
			lane: 'browser',
			values: ['b']
		});
		expect(proven.verdict).toBe('proven');
		expect(existsSync(proven.screenshotPath!)).toBe(true);
		const wrong = await host.runRow(unit, 'choose-option', spec, {
			lane: 'browser',
			values: ['WRONG']
		});
		expect(wrong.verdict).toBe('refused');
		expect((await host.runRow(unit, 'empty', { ...spec, checks: [] })).verdict).toBe(
			'not-expressible'
		);
		const badText = await host.runRow(unit, 'bad-text', {
			...spec,
			checks: [{ kind: 'text', target: { selector: 'select' } }]
		});
		expect(badText.verdict).toBe('not-expressible');
		const wrongThrows = await host.runRow(unit, 'missing-throw', spec, {
			lane: 'browser',
			throws: 'Error: ExpectedBoom'
		});
		expect(wrongThrows.verdict).toBe('refused');
	} finally {
		await host.close();
		rmSync(shotsDir, { recursive: true, force: true });
	}
}, 25_000);
