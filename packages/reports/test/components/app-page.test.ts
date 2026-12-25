import { render } from 'svelte/server';
import { describe, expect, test } from 'vitest';
import AppPage from '../../src/components/projects-sessions/hub-home/AppPage.svelte';
import type { AppEnvironmentComments } from '../../src/components/projects-sessions/hub-home/AppPage.types';
import type { AppEnvironmentItem } from '../../src/components/projects-sessions/hub-home/BrowserBar.types';

const ENVS: AppEnvironmentItem[] = [
	{
		id: 'staging',
		name: 'Staging',
		version: 'v2.4.0',
		address: 'https://staging.example.test/app',
		health: 'healthy',
		state: 'ready',
		canBeOpened: 'yes'
	},
	{
		id: 'production',
		name: 'Production',
		version: 'v2.3.9',
		address: 'https://prod.example.test/app',
		health: 'healthy',
		state: 'ready',
		canBeOpened: 'yes'
	}
];

const COMMENTS: Record<string, AppEnvironmentComments> = {
	staging: {
		environmentId: 'staging',
		version: 'v2.4.0',
		messages: [{ id: 'c-stg', threadId: 't-stg', authorName: 'Alex', text: 'Staging-only note' }]
	},
	production: {
		environmentId: 'production',
		version: 'v2.3.9',
		messages: [{ id: 'c-prd', threadId: 't-prd', authorName: 'Sam', text: 'Production-only note' }]
	}
};

describe('AppPage empty and isolation', () => {
	test('shows empty state with no sample data when environments are missing', () => {
		const html = render(AppPage, {
			props: { projectId: 'proj-a', projectName: 'Alpha', environments: [] }
		}).body;
		expect(html).toContain('Alpha');
		expect(html).toContain('No environments configured for this project.');
		expect(html).not.toContain('<iframe');
		const loadingHtml = render(AppPage, {
			props: { projectId: 'proj-a', projectName: 'Alpha', environments: [], loading: true }
		}).body;
		expect(loadingHtml).toContain('Loading environments…');
		expect(loadingHtml).not.toContain('No environments configured');
	});

	test('isolates comments strictly by environment and version', () => {
		const stagingHtml = render(AppPage, {
			props: {
				projectId: 'proj-a',
				environments: ENVS,
				initialEnvironmentId: 'staging',
				commentsByEnvironment: COMMENTS,
				onSubmitComment: async () => 'shared' as const
			}
		}).body;
		expect(stagingHtml).toContain('Staging-only note');
		expect(stagingHtml).not.toContain('Production-only note');

		const prodHtml = render(AppPage, {
			props: {
				projectId: 'proj-a',
				environments: ENVS,
				initialEnvironmentId: 'production',
				commentsByEnvironment: COMMENTS
			}
		}).body;
		expect(prodHtml).toContain('Production-only note');
		expect(prodHtml).not.toContain('Staging-only note');
		expect(prodHtml).toContain('read-only');

		const staleVersionHtml = render(AppPage, {
			props: {
				projectId: 'proj-a',
				environments: [{ ...ENVS[0], version: 'v2.5.0' }],
				initialEnvironmentId: 'staging',
				commentsByEnvironment: COMMENTS
			}
		}).body;
		expect(staleVersionHtml).not.toContain('Staging-only note');
		expect(staleVersionHtml).toContain('No comments yet.');
	});
});

describe('AppPage secure browser', () => {
	test('preserves comments when app opens in secure browser instead of iframe', () => {
		const html = render(AppPage, {
			props: {
				projectId: 'proj-a',
				environments: ENVS,
				initialEnvironmentId: 'staging',
				commentsByEnvironment: COMMENTS,
				openInSecureBrowser: true,
				onOpenSecureBrowser: () => {}
			}
		}).body;
		expect(html).not.toContain('<iframe');
		expect(html).toContain('Open in secure browser');
		expect(html).toContain('Staging-only note');
	});
});

const HEADER_PROPS = {
	projectId: 'buildflexity',
	projectName: 'BuildFlexity',
	pageName: 'Downloads',
	environments: ENVS,
	initialEnvironmentId: 'staging',
	platforms: [
		{ id: 'ios', name: 'iOS', status: 'Live', hasUi: true, builtPercent: 65 },
		{ id: 'worker', name: 'Cloudflare Worker', status: 'Live', hasUi: false, builtPercent: 44 }
	],
	selectedPlatformId: 'ios',
	commit: {
		sha: '4be81d0',
		message: 'Show which files are on the phone',
		author: 'Contributor',
		time: 'yesterday',
		branch: 'main'
	},
	commitState: { state: 'behind' as const, behindCount: 1 },
	build: {
		partId: 'Downloads',
		status: 'built-match' as const,
		builtPercent: 100,
		matchPercent: 95
	},
	buildProgress: { title: 'BuildFlexity', percent: 100, builtCount: 12, totalCount: 12 },
	inspectedPart: {
		id: 'DownloadProgress',
		name: 'Download progress',
		kind: 'Component',
		projectId: 'buildflexity',
		projectName: 'BuildFlexity'
	}
};

describe('AppPage preview header controls', () => {
	test('renders platform picker, label toggle, CommitBadge, BuildBadge, and inspector sheet', () => {
		const html = render(AppPage, { props: HEADER_PROPS }).body;
		for (const token of [
			'data-part="PlatformPicker"',
			'data-part="LabelOverlayToggle"',
			'data-part="PreviewHeaderMeta"',
			'data-part="CommitBadge"',
			'data-part="BuildBadge"',
			'4be81d0',
			'Downloads on iOS',
			'95% match',
			'data-part="PartInspectorSheet"',
			'Download progress'
		]) {
			expect(html).toContain(token);
		}
	});
});

describe('AppPage test status pill in PreviewMetaStrip', () => {
	test('renders TestStatusBadge in the commit row when test status is provided', () => {
		const html = render(AppPage, {
			props: {
				...HEADER_PROPS,
				test: { status: 'not-tested', visual: true, currentSha: '4be81d0' }
			}
		}).body;
		expect(html).toContain('data-part="TestStatusBadge"');
		expect(html).toContain('Not tested');

		const withoutTest = render(AppPage, { props: HEADER_PROPS }).body;
		expect(withoutTest).not.toContain('data-part="TestStatusBadge"');
	});
});
