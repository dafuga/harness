import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HomePage from '../../src/components/projects-sessions/hub-home/HomePage.svelte';
import SettingsPage from '../../src/components/projects-sessions/hub-home/SettingsPage.svelte';
import { toProjectBuildView } from '../../src/lib/projects-sessions/hub-home/BuildStatusFactory';
import { view as baseView } from './hub-personal-workspace.fixture';
import type { HomeView } from '../../src/components/projects-sessions/hub-home/hubHomeView.types';

const homeBase = {
	firstName: 'Daniel',
	scope: 'work' as const,
	personal: null,
	navigate: () => {},
	openVault: () => {},
	openReply: () => {}
};

test('HomePage renders loading, unavailable, and empty states cleanly', () => {
	const loading = render(HomePage, { props: { ...homeBase, view: baseView, loading: true } }).body;
	expect(loading).toContain('Loading…');
	expect(loading).toContain('hps-skel');

	const unavail = render(HomePage, {
		props: {
			...homeBase,
			view: {
				...baseView,
				trackerConnected: false,
				overview: { status: 'unavailable' },
				openAsks: [],
				reminders: null
			} as unknown as HomeView,
			retry: () => {}
		}
	}).body;
	expect(unavail).toContain('This page could not load');
	expect(unavail).toContain('Try again');

	const empty = render(HomePage, {
		props: {
			...homeBase,
			view: {
				...baseView,
				trackerConnected: true,
				openAsks: [],
				reminders: [],
				computers: {
					snapshot: {
						agents: [],
						liveOverview: { readAt: '', projects: [], machines: [], hiddenRuns: 0, omittedRows: 0 }
					}
				}
			} as unknown as HomeView
		}
	}).body;
	expect(empty).toContain('Nothing to do');
	expect(empty).toContain('New tasks and reminders will show here.');
});

test('SettingsPage renders loading, unavailable, and empty states cleanly', () => {
	const prefs = { split: true, layout: 'board' as const };
	const loading = render(SettingsPage, {
		props: { preferences: prefs, saved: true, change: () => {}, loading: true }
	}).body;
	expect(loading).toContain('Loading…');

	const unavail = render(SettingsPage, {
		props: { preferences: prefs, saved: true, change: () => {}, unavailable: true, retry: () => {} }
	}).body;
	expect(unavail).toContain('This page could not load');
	expect(unavail).toContain('Try again');

	const empty = render(SettingsPage, {
		props: { preferences: prefs, saved: true, change: () => {}, empty: true }
	}).body;
	expect(empty).toContain('Settings are not available');
	expect(empty).toContain('Sign in to change them.');
});

test('toProjectBuildView preserves optional open branches and prototype-aligned summary', () => {
	const view = toProjectBuildView({
		project: 'harness',
		commit: '6ed8e66',
		branch: 'main',
		totalParts: 126,
		builtParts: 58,
		connectedParts: 58,
		notConnectedParts: 0,
		percentBuilt: 46,
		matchPercent: 76,
		comparisonStatus: 'compared',
		comparisonNote: null,
		parts: [],
		branches: [
			{ branch: 'hub/parts-history', partsChanged: 9, lastTestedSha: '6ed8e66', testingNow: true }
		]
	});
	expect(view.branches).toHaveLength(1);
	expect(view.branches?.[0]?.branch).toBe('hub/parts-history');
	expect(view.progress.summary).toBe(
		'58 of 126 pages, components and factories are built and connected in the real app.'
	);
});
