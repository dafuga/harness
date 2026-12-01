import { adaptNavbarBrowserRow, adaptVideoEvidenceBrowserRow } from './browserRowSpecsExtra';
import type { BrowserRowSpec } from './browserRowTypes';
import type { LockedRow } from './shadowTypes';

function adaptSelectBrowserRow(row: LockedRow): BrowserRowSpec | null {
	const componentFile = 'packages/reports/src/components/shared-primitives/Select.svelte';
	if (row.caseId === 'expanded-size') {
		return {
			pkgDir: 'packages/reports',
			componentFile,
			props: { label: 'Pick', expanded: true, display: 'Shown' },
			snippets: {
				children:
					'<option value="a">A</option><option value="b">B</option><option value="c">C</option>'
			},
			renderOnly: true,
			checks: [
				{ kind: 'attr', target: { selector: 'select' }, name: 'size', equals: '3' },
				{ kind: 'count', target: { selector: '.report-select-value' }, equals: 0 }
			]
		};
	}
	if (row.caseId === 'choose-option') {
		return {
			pkgDir: 'packages/reports',
			componentFile,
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
	return null;
}

function adaptVideoGraphNavBrowserRow(row: LockedRow): BrowserRowSpec | null {
	const componentFile =
		'packages/reports/src/components/verification-evidence/VideoGraphNavigation.svelte';
	if (row.caseId === 'multi-select-choose') {
		return {
			pkgDir: 'packages/reports',
			componentFile,
			props: {
				library: {
					playlists: [
						{ id: 'main-flow', clips: [] },
						{ id: 'checkout-flow', clips: [] }
					]
				},
				selected: ''
			},
			bindings: ['selected'],
			actions: [
				{
					kind: 'selectOption',
					target: { role: 'combobox', name: 'Video path' },
					label: 'Checkout flow'
				}
			],
			checks: [{ kind: 'bound', name: 'selected', equals: 'checkout-flow' }]
		};
	}
	if (row.caseId === 'invalid-selected-reset') {
		return {
			pkgDir: 'packages/reports',
			componentFile,
			props: {
				library: {
					playlists: [
						{ id: 'a', clips: [] },
						{ id: 'b', clips: [] }
					]
				},
				selected: 'gone'
			},
			bindings: ['selected'],
			renderOnly: true,
			checks: [{ kind: 'bound', name: 'selected', equals: '' }]
		};
	}
	return null;
}

function adaptConfigTreeBrowserRow(row: LockedRow): BrowserRowSpec | null {
	if (row.caseId !== 'tree-open') return null;
	return {
		pkgDir: 'packages/reports',
		componentFile: 'packages/reports/src/components/explorer-ui/ConfigValueTree.svelte',
		props: {
			node: {
				kind: 'object',
				count: 1,
				entries: [
					{
						name: 'inner',
						node: {
							kind: 'object',
							count: 1,
							entries: [{ name: 'leaf', node: { kind: 'expression', source: '1' } }]
						}
					}
				]
			}
		},
		actions: [
			{
				kind: 'click',
				target: {
					selector: 'summary',
					within: { role: 'region', name: 'Value contents' },
					nth: 0
				}
			}
		],
		checks: [
			{
				kind: 'hasAttr',
				target: { selector: 'details', within: { role: 'region', name: 'Value contents' }, nth: 0 },
				name: 'open',
				equals: true
			},
			{ kind: 'visible', target: { text: 'leaf' }, equals: true }
		]
	};
}

function explorerFrameBase(commit = 'abc1234'): Omit<BrowserRowSpec, 'actions' | 'checks'> {
	const mediaHash = 'a'.repeat(64);
	const entity = {
		id: 'e1',
		name: 'Widget',
		category: 'components',
		unit: { sourceFiles: [{ path: 'src/Widget.svelte', media: `media/${mediaHash}.txt` }] }
	};
	const trigger = `<button type="button" data-contract-call="source" data-contract-args='${JSON.stringify([entity, null, '$element'])}'>Open source</button>`;
	return {
		pkgDir: 'packages/reports',
		componentFile: 'packages/reports/src/components/explorer-ui/ExplorerFrame.svelte',
		props: {
			host: {
				route: { branch: 'main', category: 'components' },
				scope: { commit, mode: 'snapshot' },
				head: { registry: { available: true } },
				lens: {},
				mediaBase: '/__media/'
			}
		},
		callbacks: ['host.onroute'],
		returns: { 'host.lens.href': '/components/e1' },
		routes: [{ urlPattern: `**/__media/${mediaHash}.txt`, body: 'export const widget = true;' }],
		snippets: { children: trigger }
	};
}

function adaptExplorerFrameBrowserRow(row: LockedRow): BrowserRowSpec | null {
	if (row.caseId === 'open-source') {
		return {
			...explorerFrameBase('abc'),
			actions: [{ kind: 'click', target: { role: 'button', name: 'Open source' } }],
			checks: [{ kind: 'count', target: { role: 'dialog', name: 'Widget' }, equals: 1 }]
		};
	}
	if (row.caseId === 'close-source-focus') {
		return {
			...explorerFrameBase('abc'),
			actions: [
				{ kind: 'click', target: { role: 'button', name: 'Open source' } },
				{ kind: 'press', key: 'Escape' }
			],
			checks: [
				{ kind: 'count', target: { role: 'dialog', name: 'Widget' }, equals: 0 },
				{ kind: 'activeElementName', equals: 'Open source' }
			]
		};
	}
	if (row.caseId === 'commit-change-closes') {
		return {
			...explorerFrameBase('abc'),
			actions: [
				{ kind: 'click', target: { role: 'button', name: 'Open source' } },
				{ kind: 'setProp', path: 'host.scope.commit', value: 'def' }
			],
			checks: [{ kind: 'count', target: { role: 'dialog', name: 'Widget' }, equals: 0 }]
		};
	}
	return null;
}

export function adaptBrowserRow(unitId: string, row: LockedRow): BrowserRowSpec | null {
	if (row.browser) return row.browser;
	if (unitId === 'reports.component.select') return adaptSelectBrowserRow(row);
	if (unitId === 'reports.component.verification-evidence-video-graph-navigation') {
		return adaptVideoGraphNavBrowserRow(row);
	}
	if (unitId === 'reports.component.explorer-ui-config-value-tree') {
		return adaptConfigTreeBrowserRow(row);
	}
	if (unitId === 'reports.component.harness-explorer-frame') {
		return adaptExplorerFrameBrowserRow(row);
	}
	if (unitId === 'reports.component.verification-evidence-video-evidence') {
		return adaptVideoEvidenceBrowserRow(row);
	}
	if (unitId === 'reports.component.harness-harness-navbar') {
		return adaptNavbarBrowserRow(row);
	}
	return null;
}
