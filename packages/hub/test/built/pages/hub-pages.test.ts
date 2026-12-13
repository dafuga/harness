import { render } from 'svelte/server';
import { describe, expect, test } from 'vitest';
import HubPages from '../../../src/built/HubPages.svelte';
import type { HubPageId, HubPagesProps } from '../../../src/built/HubPages.types';

// Integration: the real HubPages composition renders each actual page
// (installed by the coordinator under src/built/pages) inside the actual
// shell (src/built/components/HubPagesShell.svelte). Sentinel field values
// are caller-supplied props: they prove the glue forwards the typed
// per-view bag and invents no values of its own. Handlers are omitted, as
// SSR leaves optional onclick props unset.
const shell: HubPagesProps['shell'] = {
	accountIdentityNameAvatar: 'ZQ',
	activeScopeWorkPersonal: 'Personal'
};

function bodyFor(props: HubPagesProps): string {
	return render(HubPages, { props: { shell, ...props } }).body;
}

function expectShell(body: string): void {
	expect(body).toContain('id="brand-logo"');
	expect(body).toContain('href="/home"');
	expect(body).toContain('id="nav-tasks"');
	expect(body).toContain('href="/tasks"');
	expect(body).toContain('href="/vault"');
	expect(body).toContain('ZQ');
	expect(body).toMatch(/id="scope-personal"[^>]*aria-pressed="true"/);
}

const cases: { page: HubPageId; heading: string; sentinel: string; props: HubPagesProps }[] = [
	{
		page: 'home',
		heading: 'id="ny-title">Home<',
		sentinel: 'href="/tasks/sentinel-blocked-task"',
		props: { views: { home: { blockedTaskId: 'sentinel-blocked-task' } } }
	},
	{
		page: 'agents',
		heading: 'id="ny-title">Agents<',
		sentinel: 'Sentinel triage',
		props: { views: { agents: { triageRequests: 'Sentinel triage' } } }
	},
	{
		page: 'needsYouAnswer',
		heading: 'Approve the inbox design?',
		sentinel: 'Recommended',
		props: {
			views: {
				needsYouAnswer: { approveRecommendedUseThisLayoutOnRemainingPages: () => {} }
			}
		}
	},
	{
		page: 'plans',
		heading: 'id="ny-title">Plans<',
		sentinel: 'href="/plans/sentinel-plan"',
		props: { views: { plans: { planId: 'sentinel-plan' } } }
	},
	{
		page: 'projects',
		heading: 'id="ny-title">Projects<',
		sentinel: 'Sentinel project one',
		props: { views: { projects: { project1Name: 'Sentinel project one' } } }
	},
	{
		page: 'reminders',
		heading: 'id="ny-title">Reminders<',
		sentinel: 'Sentinel reminder',
		props: { views: { reminders: { reviewReleaseNotes: 'Sentinel reminder' } } }
	},
	{
		page: 'scheduled',
		heading: 'id="ny-title">Scheduled<',
		sentinel: 'Sentinel sync',
		props: { views: { scheduled: { morningSync: 'Sentinel sync' } } }
	},
	{
		page: 'settings',
		heading: 'id="ny-title">Settings<',
		sentinel: 'Sentinel device app',
		props: { views: { settings: { macApp: 'Sentinel device app' } } }
	},
	{
		page: 'taskDetail',
		heading: '>Check tablet layout<',
		sentinel: 'Sentinel status',
		props: { views: { taskDetail: { statusRunning: 'Sentinel status' } } }
	},
	{
		page: 'tasks',
		heading: 'id="ny-title">Tasks<',
		sentinel: 'href="/tasks/sentinel-task-one"',
		props: { views: { tasks: { taskId: 'sentinel-task-one' } } }
	},
	{
		page: 'projectDetail',
		heading: '>Sentinel detail<',
		sentinel: 'Sentinel detail',
		props: { views: { projectDetail: { projectName: 'Sentinel detail' } } }
	},
	{
		page: 'vault',
		heading: 'id="ny-title">Vault<',
		sentinel: 'Sentinel mail sign-in',
		props: { views: { vault: { signInToMail: 'Sentinel mail sign-in' } } }
	}
];

describe('HubPages renders all 12 actual pages in the actual shell', () => {
	test.each(cases)('$page renders in the shell with its supplied props', (entry) => {
		const body = bodyFor({ page: entry.page, ...entry.props });
		expectShell(body);
		expect(body).toContain(entry.heading);
		expect(body).toContain(entry.sentinel);
	});

	test('a route selects the same page as the page prop', () => {
		const bag = { views: { taskDetail: { statusRunning: 'Sentinel status' } } };
		const byRoute = bodyFor({ route: '/tasks/some-task-id', ...bag });
		expectShell(byRoute);
		expect(byRoute).toContain('>Check tablet layout<');
		expect(byRoute).toContain('Sentinel status');
		const byPage = bodyFor({ page: 'taskDetail', ...bag });
		expect(byPage).toContain('>Check tablet layout<');
	});

	test('the current pathname selects the page and wins over route', () => {
		const body = bodyFor({
			pathname: '/vault',
			route: '/plans',
			views: { vault: { signInToMail: 'Sentinel mail sign-in' } }
		});
		expectShell(body);
		expect(body).toContain('id="ny-title">Vault<');
		expect(body).toContain('Sentinel mail sign-in');
	});

	test('the page prop wins over the current pathname', () => {
		const body = bodyFor({
			page: 'plans',
			pathname: '/vault',
			views: { plans: { planId: 'sentinel-plan' }, vault: { signInToMail: 'Sentinel vault' } }
		});
		expect(body).toContain('id="ny-title">Plans<');
		expect(body).toContain('href="/plans/sentinel-plan"');
		expect(body).not.toContain('Sentinel vault');
	});

	test('an active page with no supplied bag renders only the shell, no sample defaults', () => {
		const body = bodyFor({ pathname: '/home' });
		expectShell(body);
		expect(body).not.toContain('id="ny-title"');
		expect(body).not.toContain('72% quota remaining');
	});

	test('an active page with an empty bag renders only the shell, no sample defaults', () => {
		const body = bodyFor({ page: 'home', views: { home: {} } });
		expectShell(body);
		expect(body).not.toContain('id="ny-title"');
		expect(body).not.toContain('72% quota remaining');
	});

	test('an unmatched route renders only the shell, no page', () => {
		const body = bodyFor({ route: '/no-such-route' });
		expectShell(body);
		expect(body).not.toContain('id="ny-title"');
	});

	test('no page and no route renders only the shell', () => {
		const body = bodyFor({});
		expectShell(body);
		expect(body).not.toContain('id="ny-title"');
	});
});
