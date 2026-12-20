import { render } from 'svelte/server';
import { describe, expect, test } from 'vitest';
import AppPageModal from '../../src/components/projects-sessions/hub-home/AppPageModal.svelte';
import ProjectsPage from '../../src/components/projects-sessions/hub-home/ProjectsPage.svelte';
import type { HomeView } from '../../src/components/projects-sessions/hub-home/hubHomeView.types';

function makeView(withProject: boolean): HomeView {
	return {
		overview: null,
		agents: null,
		openAsks: [],
		reminders: null,
		controlled: [],
		plans: null,
		schedule: null,
		pastDue: [],
		quota: null,
		projects: withProject
			? [{ id: 'proj-alpha', name: 'Alpha', slug: 'alpha', role: 'owner' } as never]
			: [],
		projectsFailed: false,
		trackerProjects: null,
		projectSnapshots: {},
		work: { rows: [], more: 0 } as never,
		owner: true,
		needsMac: false,
		linkedComputers: 0,
		computers: null,
		trackerConnected: false,
		quotaConnected: false,
		now: 0
	};
}

describe('ProjectsPage App integration', () => {
	test('shows Open App button only when a real project is selected', () => {
		const withProj = render(ProjectsPage, { props: { view: makeView(true) } }).body;
		expect(withProj).toContain('data-action="open-app"');
		expect(withProj).toContain('Open app');

		const empty = render(ProjectsPage, { props: { view: makeView(false) } }).body;
		expect(empty).not.toContain('data-action="open-app"');
	});

	test('AppPageModal renders loading state honestly without sample environments', () => {
		const html = render(AppPageModal, {
			props: {
				projectId: 'proj-alpha',
				projectName: 'Alpha',
				allowedHosts: ['staging.example.test'],
				initialOpen: true,
				onClose: () => {}
			}
		}).body;
		expect(html).toContain('Alpha');
		expect(html).toContain('Loading environments…');
		expect(html).not.toContain('<iframe');
	});
});

test('Harness opens from the catalog even without a collaboration project', () => {
	const body = render(ProjectsPage, {
		props: { view: makeView(false), readExplorer: async () => [] }
	}).body;
	expect(body).toContain('data-action="open-app"');
	expect(body).toContain('Open app');
});
