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

	test('AppPageModal renders commit line in PreviewMetaStrip when commit is provided', () => {
		const html = render(AppPageModal, {
			props: {
				projectId: 'harness',
				projectName: 'Harness Hub',
				initialOpen: true,
				pageName: 'Projects',
				commit: {
					sha: 'a884a9e1234567890abcdef1234567890abcdef1',
					message: 'feat: wire live build status',
					author: 'Test Author',
					time: 'today 08:40',
					branch: 'main'
				},
				commitState: { state: 'main' },
				buildProgress: {
					title: 'Harness Hub',
					percent: 100,
					builtCount: 12,
					totalCount: 12,
					summary: '12 of 12 parts built.'
				},
				onClose: () => {}
			}
		}).body;
		expect(html).toContain('data-part="PreviewHeaderMeta"');
		expect(html).toContain('a884a9e');
		expect(html).toContain('main');
		expect(html).toContain('feat: wire live build status');
		expect(html).toContain('100% built');
	});
});

test('Harness opens from the catalog even without a collaboration project', () => {
	const body = render(ProjectsPage, {
		props: { view: makeView(false), readExplorer: async () => [] }
	}).body;
	expect(body).toContain('data-action="open-app"');
	expect(body).toContain('Open app');
});
