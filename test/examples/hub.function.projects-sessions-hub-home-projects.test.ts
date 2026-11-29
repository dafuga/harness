import type { ProjectSnapshot } from '../../packages/desktop/src/models/development-tooling/Desktop.types';
import type { CatalogEntity } from '../../packages/desktop/src/models/development-tooling/DesktopEntity.types';
import {
	projectInventory,
	inventorySummary
} from '../../packages/reports/src/components/projects-sessions/hub-home/hubHomeProjects';
import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';

function entity(id: string, category: 'pages' | 'components' | 'services'): CatalogEntity {
	return {
		id,
		category,
		kind: category,
		title: id,
		summary: '',
		changed: false,
		planned: false,
		hasPlan: false,
		lifecycle: null,
		verification: 'unknown',
		verificationNote: '',
		latestVersion: null,
		approvedVersion: null,
		threadCount: 0,
		thumbnail: null
	};
}

function snapshot(entities: CatalogEntity[], name = 'Local Project'): ProjectSnapshot {
	return {
		project: { name, root: '/workspace', kind: 'local' },
		revision: { branch: 'main', commit: 'abc123', tip: 'abc123', atTip: true },
		branches: [],
		commits: [],
		entities,
		writable: true
	};
}

test('Counts only pages and components', () => {
	const source = [
		entity('app.z.pages.Home', 'pages'),
		entity('app.a.components.Card', 'components'),
		entity('app.a.services.Api', 'services'),
		entity('app.z.pages.About', 'pages')
	];
	const input = snapshot(source);
	const output = projectInventory(input);
	expect(output.pages).toEqual([source[0], source[3]]);
	expect(output.components).toEqual([source[1]]);
	expect(output.apps).toEqual([['app', { pages: 2, components: 1 }]]);
	recordExampleCases(
		{
			unitId: 'hub.function.projects-sessions-hub-home-projects',
			symbol: 'projectInventory',
			evidence: 'examples-cases',
			state: 'counts-only-pages-and-components',
			file: 'counts-only-pages-and-components.json'
		},
		[{ name: 'filters services and preserves category source order', input, output }]
	);
});

test('Groups named applications and local entities', () => {
	const input = snapshot(
		[
			entity('zeta.web.pages.Home', 'pages'),
			entity('local-page', 'pages'),
			entity('alpha.web.components.Button', 'components'),
			entity('zeta.web.components.Card', 'components')
		],
		'Fallback App'
	);
	const output = projectInventory(input);
	expect(output.apps).toEqual([
		['zeta', { pages: 1, components: 1 }],
		['Fallback App', { pages: 1, components: 0 }],
		['alpha', { pages: 0, components: 1 }]
	]);
	recordExampleCases(
		{
			unitId: 'hub.function.projects-sessions-hub-home-projects',
			symbol: 'projectInventory',
			evidence: 'examples-cases',
			state: 'groups-named-applications-and-local-entities',
			file: 'groups-named-applications-and-local-entities.json'
		},
		[{ name: 'uses application prefixes and snapshot name in page-first order', input, output }]
	);
});

test('Uses singular and plural inventory labels', () => {
	const empty = projectInventory(snapshot([]));
	const emptySummary = inventorySummary(empty);
	expect(emptySummary).toBe('0 apps · 0 pages · 0 components');
	recordExampleCases(
		{
			unitId: 'hub.function.projects-sessions-hub-home-projects',
			symbol: 'projectInventory',
			evidence: 'examples-cases',
			state: 'uses-singular-and-plural-inventory-labels',
			file: 'uses-singular-and-plural-inventory-labels.json'
		},
		[{ name: 'formats an empty inventory', input: empty, output: emptySummary }]
	);
	const input = snapshot([
		entity('app.web.pages.Home', 'pages'),
		entity('app.web.components.Card', 'components'),
		entity('app.web.components.Button', 'components')
	]);
	const inventory = projectInventory(input);
	const summary = inventorySummary(inventory);
	expect(summary).toBe('1 app · 1 page · 2 components');
	recordExampleCases(
		{
			unitId: 'hub.function.projects-sessions-hub-home-projects',
			symbol: 'projectInventory',
			evidence: 'examples-cases',
			state: 'uses-singular-and-plural-inventory-labels',
			file: 'uses-singular-and-plural-inventory-labels.json'
		},
		[
			{
				name: 'formats one app and page with multiple components',
				input: inventory,
				output: summary
			}
		]
	);
});
