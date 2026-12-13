import { describe, expect, test } from 'vitest';
import {
	explorerMountAllowed,
	explorerPageForPath,
	explorerRoutes,
	isSecureIdSegment,
	projectComponentHref,
	projectComponentsHref,
	projectFactoryHref,
	projectFactoriesHref,
	projectPageHref,
	projectPagesHref,
	projectPartsHref,
	resolveExplorerMount
} from '../../src/utils/projects-sessions/explorerRoutes';
import type {
	ExplorerLoadRequest,
	ExplorerPartsSource,
	ExplorerViews
} from '../../src/utils/projects-sessions/explorerRoutes.types';

describe('explorerRoutes table', () => {
	test('covers the seven project-parts pages exactly once, Projects active', () => {
		expect(explorerRoutes.map((entry) => entry.page)).toEqual([
			'projectParts',
			'projectPages',
			'projectPageDetail',
			'projectComponents',
			'projectComponentDetail',
			'projectFactories',
			'projectFactoryDetail'
		]);
		expect(explorerRoutes.map((entry) => entry.pattern)).toEqual([
			'/projects/:id/parts',
			'/projects/:id/parts/pages',
			'/projects/:id/parts/pages/:partId',
			'/projects/:id/parts/components',
			'/projects/:id/parts/components/:partId',
			'/projects/:id/parts/factories',
			'/projects/:id/parts/factories/:partId'
		]);
		for (const entry of explorerRoutes) expect(entry.nav).toBe('projects');
	});
});

describe('explorerPageForPath', () => {
	test.each([
		['/projects/harness/parts', 'projectParts', null],
		['/projects/harness/parts/', 'projectParts', null],
		['/projects/harness/parts/pages', 'projectPages', null],
		['/projects/harness/parts/pages/home-page', 'projectPageDetail', 'home-page'],
		['/projects/harness/parts/components', 'projectComponents', null],
		['/projects/harness/parts/components/task-card', 'projectComponentDetail', 'task-card'],
		['/projects/harness/parts/factories', 'projectFactories', null],
		['/projects/harness/parts/factories/pages-factory', 'projectFactoryDetail', 'pages-factory'],
		['/projects/harness/parts/pages/home-page?tab=states', 'projectPageDetail', 'home-page'],
		['/projects/harness/parts/pages/home-page#top', 'projectPageDetail', 'home-page']
	])('resolves %s to %s', (pathname, page, partId) => {
		const match = explorerPageForPath(pathname);
		expect(match?.page).toBe(page);
		expect(match?.projectId).toBe('harness');
		expect(match?.partId).toBe(partId);
	});

	test.each([
		'/',
		'/projects',
		'/projects/harness',
		'/projects/harness/parts/other',
		'/projects/harness/parts/pages/a/b',
		'/projects/harness/parts/pages/',
		'/nope/parts/pages/x'
	])('returns null for unbound route %s', (pathname) => {
		// The pages/ case has no part segment, so it is the list, not a detail.
		if (pathname === '/projects/harness/parts/pages/') {
			expect(explorerPageForPath(pathname)?.page).toBe('projectPages');
			return;
		}
		expect(explorerPageForPath(pathname)).toBeNull();
	});

	test.each([
		'/projects/../parts',
		'/projects/%2e%2e/parts',
		'/projects/harness/parts/pages/%2e%2e',
		'/projects/harness/parts/pages/a%2Fb',
		'/projects/harness/parts/pages/%2Fetc',
		'/projects/harness/parts/pages/bad%3Fid',
		'/projects/harness/parts/pages/%E0%A4%A',
		'/projects/%20harness/parts'
	])('rejects unsafe ids in %s', (pathname) => {
		expect(explorerPageForPath(pathname)).toBeNull();
	});
});

describe('isSecureIdSegment', () => {
	test.each(['', ' ', ' lead', 'trail ', '.', '..', 'a/b', 'a\\b', 'a?b', 'a#b', 'a\u0001b'])(
		'rejects %j',
		(id) => {
			expect(isSecureIdSegment(id)).toBe(false);
		}
	);

	test.each(['harness', 'home-page', 'Page_1.2', 'café'])('accepts %j', (id) => {
		expect(isSecureIdSegment(id)).toBe(true);
	});
});

describe('plain href builders', () => {
	test('build exact plain links for secure ids', () => {
		expect(projectPartsHref('harness')).toBe('/projects/harness/parts');
		expect(projectPagesHref('harness')).toBe('/projects/harness/parts/pages');
		expect(projectPageHref('harness', 'home-page')).toBe('/projects/harness/parts/pages/home-page');
		expect(projectComponentsHref('harness')).toBe('/projects/harness/parts/components');
		expect(projectComponentHref('harness', 'task-card')).toBe(
			'/projects/harness/parts/components/task-card'
		);
		expect(projectFactoriesHref('harness')).toBe('/projects/harness/parts/factories');
		expect(projectFactoryHref('harness', 'pages-factory')).toBe(
			'/projects/harness/parts/factories/pages-factory'
		);
	});

	test('encode ids and round-trip through the matcher', () => {
		const href = projectPageHref('café', 'my page');
		expect(href).toBe('/projects/caf%C3%A9/parts/pages/my%20page');
		expect(explorerPageForPath(href ?? '')).toMatchObject({
			page: 'projectPageDetail',
			projectId: 'café',
			partId: 'my page'
		});
	});

	test('return null on unsafe ids instead of fabricating a link', () => {
		for (const bad of ['', '.', '..', 'a/b', 'a\\b', 'a?b', 'a#b', ' lead']) {
			expect(projectPartsHref(bad)).toBeNull();
			expect(projectPageHref('harness', bad)).toBeNull();
			expect(projectPageHref(bad, 'home-page')).toBeNull();
			expect(projectComponentHref(bad, 'task-card')).toBeNull();
			expect(projectFactoryHref('harness', bad)).toBeNull();
		}
	});
});

function sourceReturning(bag: Readonly<Record<string, unknown>> | null | undefined): {
	source: ExplorerPartsSource;
	requests: ExplorerLoadRequest[];
} {
	const requests: ExplorerLoadRequest[] = [];
	const source: ExplorerPartsSource = {
		async load(request) {
			requests.push(request);
			return bag as ExplorerViews[typeof request.page];
		}
	};

	return { source, requests };
}

describe('resolveExplorerMount mounts only genuine API bags', () => {
	test('mounts a non-empty source bag verbatim with the matched ids', async () => {
		const bag = { projectId: 'harness', counts: { pages: 2 }, statuses: { pages: 'sentinel-ok' } };
		const { source, requests } = sourceReturning(bag);
		const result = await resolveExplorerMount({
			pathname: '/projects/harness/parts',
			source
		});
		expect(result).toEqual({
			match: { page: 'projectParts', projectId: 'harness', partId: null, section: null },
			mount: true,
			bag,
			failure: null
		});
		expect(requests).toEqual([{ page: 'projectParts', projectId: 'harness', partId: null }]);
		expect(result.bag).toBe(bag);
		expect(explorerMountAllowed(true, result)).toBe(true);
		expect(explorerMountAllowed(false, result)).toBe(false);
	});

	test('passes detail ids to the source', async () => {
		const { source, requests } = sourceReturning({ title: 'Sentinel factory' });
		const result = await resolveExplorerMount({
			pathname: '/projects/harness/parts/factories/pages-factory',
			source
		});
		expect(result.mount).toBe(true);
		expect(requests).toEqual([
			{ page: 'projectFactoryDetail', projectId: 'harness', partId: 'pages-factory' }
		]);
	});
});

describe('resolveExplorerMount rejects missing or unsafe data', () => {
	test('fails closed with no source, no bag, an empty bag or a source failure', async () => {
		const pathname = '/projects/harness/parts/pages';
		expect(await resolveExplorerMount({ pathname })).toMatchObject({
			mount: false,
			bag: null,
			failure: 'no-source'
		});
		for (const bag of [undefined, null, {}] as const) {
			const empty = await resolveExplorerMount({ pathname, source: sourceReturning(bag).source });
			expect(empty).toMatchObject({ mount: false, bag: null, failure: 'empty-bag' });
		}
		const failing: ExplorerPartsSource = { load: () => Promise.reject(new Error('sentinel')) };
		expect(await resolveExplorerMount({ pathname, source: failing })).toMatchObject({
			mount: false,
			bag: null,
			failure: 'source-error'
		});
	});

	test('never asks the source for an unmatched or unsafe route', async () => {
		const { source, requests } = sourceReturning({ title: 'Sentinel' });
		for (const pathname of ['/nope', '/projects/harness/parts/pages/%2e%2e']) {
			const result = await resolveExplorerMount({ pathname, source });
			expect(result).toEqual({ match: null, mount: false, bag: null, failure: 'no-route' });
			expect(explorerMountAllowed(true, result)).toBe(false);
		}
		expect(requests).toEqual([]);
	});
});
