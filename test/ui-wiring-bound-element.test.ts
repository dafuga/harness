import { describe, expect, it } from 'vitest';
import {
	boundElementDataIssues,
	matchesCandidateText
} from '../src/commands/development-tooling/factory-command/uiWiringBoundElement';
import {
	designFramingIssues,
	resolveUiWiringDesign
} from '../src/commands/development-tooling/factory-command/uiWiringDesign';
import { coverage } from '../src/commands/development-tooling/factory-command/uiWiringPlan';
import type { AnnotatedView } from '../src/commands/development-tooling/factory-command/uiWiringViews.types';

function makePageView(
	callouts: AnnotatedView['callouts'],
	unmatched: AnnotatedView['unmatched'] = []
): AnnotatedView[] {
	return [
		{
			id: 'page-desktop',
			title: 'Page desktop',
			scope: 'page',
			viewport: 'desktop',
			width: 1440,
			height: 900,
			imageDataUri: 'data:image/png;base64,AA==',
			callouts,
			unmatched
		}
	];
}

describe('bound element data verification and framing guards', () => {
	it('never matches a 1-letter avatar "a" against "Overview status" in text fallback', () => {
		expect(matchesCandidateText('a', 'Overview status')).toBe(false);
		expect(matchesCandidateText('s', 'Session status')).toBe(false);
		expect(matchesCandidateText('3 linked computers 72 quota remaining', 'Linked computers')).toBe(true);
		expect(matchesCandidateText('Needs you 4', 'Needs you')).toBe(true);
	});

	it('refuses an operation field bound to the Account avatar "A" or unrelated element text', () => {
		const views = makePageView([
			{
				index: 1,
				kind: 'field',
				label: 'Overview status',
				selector: 'main p.ny-quiet-line [data-status="overview"]',
				component: 'packages/reports/src/built/pages/HubHomePage.svelte',
				prop: 'overviewStatus',
				factory: 'ReadOverviewStatus',
				step: 'read-overview-status',
				port: 'overview',
				missing: false,
				matchedText: 'A',
				box: { x: 1320, y: 12, width: 28, height: 28 }
			},
			{
				index: 2,
				kind: 'field',
				label: 'Usage quota',
				selector: 'button#pg-sign-out',
				component: 'packages/reports/src/built/pages/HubSettingsPage.svelte',
				prop: 'quota',
				factory: 'ReadQuota',
				step: 'read-quota',
				port: 'quota',
				missing: false,
				matchedText: 'Sign out',
				box: { x: 100, y: 200, width: 80, height: 32 }
			}
		]);

		const issues = boundElementDataIssues(views);
		expect(issues.some((i) => i.includes('overviewStatus') && i.includes('does not show'))).toBe(true);
		expect(issues.some((i) => i.includes('quota') && i.includes('does not show'))).toBe(true);
	});

	it('refuses an operation field that matched no element on the artboard', () => {
		const views = makePageView([], [
			{
				kind: 'field',
				label: 'Overview status',
				selector: 'main [data-status="missing"]',
				component: 'packages/reports/src/built/pages/HubHomePage.svelte',
				prop: 'overviewStatus',
				factory: 'ReadOverviewStatus',
				step: 'read-overview-status',
				missing: false
			}
		]);
		const issues = boundElementDataIssues(views);
		expect(issues.some((i) => i.includes('overviewStatus') && i.includes('does not match any element'))).toBe(true);
	});

	it('accepts operation fields whose bound elements show matching data', () => {
		const views = makePageView([
			{
				index: 1,
				kind: 'field',
				label: 'Needs you',
				selector: 'main .ny-grid > li:nth-of-type(1) .ny-q',
				component: 'packages/reports/src/built/components/StatusCard.svelte',
				prop: 'needsYouCount',
				factory: 'ReadOverviewStatus',
				step: 'read-overview-status',
				port: 'overview',
				missing: false,
				matchedText: 'Needs you 4',
				box: { x: 40, y: 120, width: 200, height: 40 }
			},
			{
				index: 2,
				kind: 'field',
				label: 'Linked computers',
				selector: 'main p.ny-quiet-line',
				component: 'packages/reports/src/built/pages/HubHomePage.svelte',
				prop: 'computers',
				factory: 'ReadComputers',
				step: 'read-computers',
				port: 'computers',
				missing: false,
				matchedText: '3 linked computers · 72% quota remaining',
				box: { x: 40, y: 400, width: 320, height: 24 }
			},
			{
				index: 3,
				kind: 'field',
				label: 'Quota status',
				selector: 'main p.ny-quiet-line',
				component: 'packages/reports/src/built/pages/HubHomePage.svelte',
				prop: 'quota',
				factory: 'ReadQuota',
				step: 'read-quota',
				port: 'quota',
				missing: false,
				matchedText: '3 linked computers · 72% quota remaining',
				box: { x: 40, y: 400, width: 320, height: 24 }
			},
			{
				index: 4,
				kind: 'field',
				label: 'Question title',
				selector: 'main h1, h1#ny-title, h1',
				component: 'packages/reports/src/built/components/PageHeading.svelte',
				prop: 'title',
				factory: 'ReadOpenAsks',
				step: 'read-open-asks',
				port: 'asks',
				missing: false,
				matchedText: 'Approve production deploy',
				box: { x: 40, y: 60, width: 420, height: 42 }
			}
		]);

		expect(boundElementDataIssues(views)).toEqual([]);
	});

	it('rejects HubHomePage artboards that contain sidebar, topbar, or chief-btn', () => {
		const framedHtml =
			'<header class="topbar"><button class="acct-btn">A</button></header><aside class="sidebar">Nav</aside><main><h1>Home</h1></main><button class="chief-btn">Chief of Staff</button>';
		const issues = designFramingIssues('HubHomePage', 'page', [
			{ viewport: 'desktop', html: framedHtml, css: 'body{background:#f2efe3}' }
		]);
		expect(issues.some((i) => i.includes('sidebar or top bar'))).toBe(true);
	});

	it('skips duplicate Unmapped action for compound anchor selectors bound as route', () => {
		const issues: string[] = [];
		const sel1 = 'nav.ex-crumb a:nth-of-type(1)';
		const sel2 = 'nav.ex-tabs a:nth-of-type(2)';
		coverage(
			[
				{ kind: 'action', selector: sel1, label: 'Harness' },
				{ kind: 'action', selector: sel2, label: 'Components' }
			],
			{
				bindings: [
					{
						kind: 'route',
						selector: sel1,
						label: 'Harness',
						component: 'src/pages/ProjectParts.svelte',
						prop: 'crumbHarness',
						factory: 'route',
						step: '/projects/:id',
						port: 'navigate',
						route: '/projects/:id',
						apiRequest: 'local only'
					},
					{
						kind: 'route',
						selector: sel2,
						label: 'Components',
						component: 'src/pages/ProjectParts.svelte',
						prop: 'tabComponents',
						factory: 'route',
						step: '/projects/:id/parts/components',
						port: 'navigate',
						route: '/projects/:id/parts/components',
						apiRequest: 'local only'
					}
				],
				states: [
					{ name: 'populated', when: 'loaded', shows: 'parts' },
					{ name: 'empty', notApplicable: 'n/a' },
					{ name: 'loading', notApplicable: 'n/a' },
					{ name: 'error', notApplicable: 'n/a' },
					{ name: 'disabled', notApplicable: 'n/a' },
					{ name: 'offline', notApplicable: 'n/a' },
					{ name: 'pending approval', notApplicable: 'n/a' }
				]
			},
			issues
		);
		expect(issues).toEqual([]);
	});
});
