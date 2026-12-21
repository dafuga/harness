import { createRawSnippet } from 'svelte';
import { render } from 'svelte/server';
import { expect, test } from 'vitest';
const emptySnippet = createRawSnippet(() => ({ render: () => '' }));
import AppPage from '../../src/components/projects-sessions/hub-home/AppPage.svelte';
import PageHeader from '../../src/components/projects-sessions/hub-home/PageHeader.svelte';
import { resolveAppMeta } from '../../src/lib/projects-sessions/hub-home/resolveAppMeta';
import PartCard from '../../src/components/projects-sessions/hub-home/PartCard.svelte';
import PartDetailSheet from '../../src/components/projects-sessions/hub-home/PartDetailSheet.svelte';
import PartDetailTabs from '../../src/components/projects-sessions/hub-home/PartDetailTabs.svelte';
import PlatformsPage from '../../src/components/projects-sessions/hub-home/PlatformsPage.svelte';
import ProjectsPage from '../../src/components/projects-sessions/hub-home/ProjectsPage.svelte';
import type {
	Placement,
	Platform
} from '../../src/lib/projects-sessions/hub-home/PlatformsFactory';
import { view } from './hub-personal-workspace.fixture';
import {
	basePart,
	branchCommit,
	commitBuild,
	diffData,
	differsBuild,
	mainCommit
} from './projects-commit-build.fixture';

test('PartCard shows CommitBadge mini and BuildBadge pill when provided, and stays empty when absent', () => {
	const rich = render(PartCard, {
		props: { part: basePart, commit: branchCommit, build: differsBuild, onOpen: () => {} }
	}).body;
	expect(rich).toContain('data-part="CommitBadge"');
	expect(rich).toContain('23e1b99');
	expect(rich).toContain('branch');
	expect(rich).toContain('data-part="BuildBadge"');
	expect(rich).toContain('Built, differs · 65%');

	const empty = render(PartCard, { props: { part: basePart, onOpen: () => {} } }).body;
	expect(empty).not.toContain('data-part="CommitBadge"');
	expect(empty).not.toContain('data-part="BuildBadge"');
});

test('ProjectsPage renders BuildProgress under project chips only when data is provided', () => {
	const withData = render(ProjectsPage, {
		props: { view, commitBuild, readExplorer: async () => [basePart] }
	}).body;
	expect(withData).toMatch(
		/aria-label="Choose a project".*data-part="BuildProgress".*Harness Hub: 48% built/s
	);
	expect(withData).toContain('Looks 76% like the prototype');
	expect(withData).toContain(
		'58 of 122 pages, components and factories are built and connected in the real app.'
	);

	const withoutData = render(ProjectsPage, {
		props: { view, readExplorer: async () => [basePart] }
	}).body;
	expect(withoutData).not.toContain('data-part="BuildProgress"');
});

test('PartDetailSheet shows CommitBadge, Overview/History tabs, BuildBadge and missing parts', () => {
	const html = render(PartDetailSheet, {
		props: {
			part: basePart,
			commit: branchCommit,
			build: differsBuild,
			history: {
				commits: [branchCommit.commit, mainCommit.commit],
				currentSha: branchCommit.commit.sha
			},
			onClose: () => {},
			onOpenCompare: () => {},
			onOpenPart: () => {},
			onOpenPr: () => {}
		}
	}).body;
	for (const expected of [
		'data-part="CommitBadge"',
		'23e1b99',
		'PR #1612',
		'Overview',
		'History · 2',
		'data-part="BuildBadge"',
		'Compare side by side',
		'Quota',
		'app factory, not built'
	])
		expect(html).toContain(expected);
});

test('PartDetailTabs renders HistoryList and CommitDiffView when selected', () => {
	const historyHtml = render(PartDetailTabs, {
		props: {
			partId: 'TasksPage',
			partLabel: 'Tasks',
			commit: branchCommit,
			build: differsBuild,
			history: {
				commits: [branchCommit.commit, mainCommit.commit],
				currentSha: branchCommit.commit.sha
			},
			initialTab: 'history',
			overview: emptySnippet
		}
	}).body;
	expect(historyHtml).toContain('data-part="HistoryList"');
	expect(historyHtml).toContain('Compare two');

	const diffHtml = render(PartDetailTabs, {
		props: {
			partId: 'TasksPage',
			partLabel: 'Tasks',
			commit: branchCommit,
			initialTab: 'history',
			initialDiff: diffData,
			overview: emptySnippet
		}
	}).body;
	expect(diffHtml).toContain('data-part="CommitDiffView"');
	expect(diffHtml).toContain('packages/hub/src/TaskCard.svelte');
});

test('PlatformsPage cards and matrix render CommitBadge and BuildBadge per platform', () => {
	const platforms: Platform[] = ['ios', 'web'].map((id) => ({
		id,
		name: id === 'ios' ? 'iPhone' : 'Web',
		status: 'Live',
		description: '',
		technology: id,
		path: id,
		version: '1.0.0',
		build: null,
		recordedAt: null,
		adapters: []
	}));
	const rows: Placement[] = [{ part: basePart, kind: 'Pages', on: ['ios', 'web'] }];
	const html = render(PlatformsPage, {
		props: { platforms, rows, commitBuild, onOpen: () => {} }
	}).body;
	expect(html.match(/data-part="CommitBadge"/g)?.length).toBeGreaterThanOrEqual(4);
	expect(html.match(/data-part="BuildBadge"/g)?.length).toBeGreaterThanOrEqual(4);
	expect(html).toContain('Built, differs · 82%');
	expect(html).toContain('507a93e');

	const empty = render(PlatformsPage, { props: { platforms, rows, onOpen: () => {} } }).body;
	expect(empty).not.toContain('data-part="CommitBadge"');
	expect(empty).not.toContain('data-part="BuildBadge"');
});

test('PageHeader expanded composition shows CommitBadge, BuildBadge summary and part state marks', () => {
	const html = render(PageHeader, {
		props: { title: 'Projects', composition: 'projects', expanded: true, commitBuild }
	}).body;
	for (const expected of [
		'How this page is made',
		'data-part="CommitBadge"',
		'data-part="BuildBadge"',
		'17 of 28 parts built and connected',
		'looks 65% like the prototype',
		'branch',
		'1 behind',
		'not built'
	])
		expect(html).toContain(expected);
});

test('AppPage renders PreviewMetaStrip commit line resolved when ProjectsPage is absent', () => {
	const meta = resolveAppMeta({
		projectCommit: mainCommit.commit.sha,
		projectBranch: 'main',
		projectProgress: commitBuild.projectProgress,
		parts: { HubHomePage: { commit: mainCommit } }
	});
	const html = render(AppPage, {
		props: {
			projectId: 'harness',
			projectName: 'Harness',
			environments: [],
			commit: meta?.commit?.commit,
			commitState: meta?.commit?.stateInfo,
			build: meta?.build,
			buildProgress: commitBuild.projectProgress,
			pageName: 'Projects'
		}
	}).body;
	expect(html).toContain('data-part="PreviewHeaderMeta"');
	expect(html).toContain('data-part="CommitBadge"');
	expect(html).toContain('507a93e');
	expect(html).toContain('main');
	expect(html).toContain(mainCommit.commit.message);
});
