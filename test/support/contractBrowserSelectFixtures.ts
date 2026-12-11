import type { BrowserRowSpec } from '../../scripts/contract-tester/browserRowTypes';
import type { LockedRow } from '../../scripts/contract-tester/shadowTypes';
import { runContextCheck } from '../contract-tester-type-rows.cases';

export function selectChoiceSpec(): BrowserRowSpec {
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

export function selectSsrRow(values: unknown[]): LockedRow {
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

export function typeOnlyTaskDoc() {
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
