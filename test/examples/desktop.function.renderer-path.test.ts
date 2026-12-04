import { test } from 'vitest';
import { rendererPath } from '../../packages/desktop/src/utils/reports-media/rendererPath';
import { recordExampleCases } from '../support/recordExampleCases';
import { expect } from '../verificationExpect';

test('Gives a default route outside the Harness branch path', () => {
	const paths = ['', '/other', '/harness/home'];
	const routes = paths.map((path) => rendererPath(path));
	const defaultRoute = {
		branch: null,
		commit: null,
		category: 'pages',
		entityId: null,
		tab: null
	};

	expect(routes).toEqual([defaultRoute, defaultRoute, defaultRoute]);
	recordExampleCases(
		{
			unitId: 'desktop.function.renderer-path',
			symbol: 'rendererPath',
			state: 'gives-a-default-route-outside-the-harness-branch-path',
			evidence: 'examples-cases',
			file: 'gives-a-default-route-outside-the-harness-branch-path.json'
		},
		paths.map((path, index) => ({
			name: `returns the default route for ${JSON.stringify(path)}`,
			input: { path },
			output: routes[index]
		}))
	);
});

test('Decodes branch and entity names in a branch path', () => {
	const path = '/harness/branch/topic%2Fone/components/team.widget%20a/source';
	const route = rendererPath(path);

	expect(route).toEqual({
		branch: 'topic/one',
		commit: null,
		category: 'components',
		entityId: 'team.widget a',
		tab: 'source'
	});
	recordExampleCases(
		{
			unitId: 'desktop.function.renderer-path',
			symbol: 'rendererPath',
			state: 'decodes-branch-and-entity-names-in-a-branch-path',
			evidence: 'examples-cases',
			file: 'decodes-branch-and-entity-names-in-a-branch-path.json'
		},
		[{ name: 'decodes branch and entity segments', input: { path }, output: route }]
	);
});

test('Reads an optional pinned commit and category', () => {
	const pinnedPath = '/harness/branch/main/commit/abc123/layouts/home/evidence';
	const pinnedRoute = rendererPath(pinnedPath);
	expect(pinnedRoute).toEqual({
		branch: 'main',
		commit: 'abc123',
		category: 'layouts',
		entityId: 'home',
		tab: 'evidence'
	});
	const unknownCategoryPath = '/harness/branch/main/unknown/home/source';
	const unknownCategoryRoute = rendererPath(unknownCategoryPath);
	expect(unknownCategoryRoute).toEqual({
		branch: 'main',
		commit: null,
		category: 'pages',
		entityId: 'home',
		tab: 'source'
	});
	recordExampleCases(
		{
			unitId: 'desktop.function.renderer-path',
			symbol: 'rendererPath',
			state: 'reads-an-optional-pinned-commit-and-category',
			evidence: 'examples-cases',
			file: 'reads-an-optional-pinned-commit-and-category.json'
		},
		[
			{
				name: 'reads a pinned commit and recognized category',
				input: { path: pinnedPath },
				output: pinnedRoute
			},
			{
				name: 'defaults an unknown category to pages',
				input: { path: unknownCategoryPath },
				output: unknownCategoryRoute
			}
		]
	);
});
