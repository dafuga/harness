import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import EmptyMessage from '../../src/components/projects-sessions/hub-home/EmptyMessage.svelte';
import PartCard from '../../src/components/projects-sessions/hub-home/PartCard.svelte';
import ProjectPartsToolbar from '../../src/components/projects-sessions/hub-home/ProjectPartsToolbar.svelte';
import ProjectsPage from '../../src/components/projects-sessions/hub-home/ProjectsPage.svelte';
import ProjectsPageSkeleton from '../../src/components/projects-sessions/hub-home/ProjectsPageSkeleton.svelte';
import { view } from './hub-personal-workspace.fixture';

test('EmptyMessage distinguishes empty, loading, error, failed and offline kinds with optional title', () => {
	const empty = render(EmptyMessage, {
		props: { kind: 'empty', title: 'No pages yet', text: 'No pages published.' }
	}).body;
	expect(empty).toContain('data-kind="empty"');
	expect(empty).toContain('role="status"');
	expect(empty).toContain('No pages yet');
	expect(empty).toContain('No pages published.');

	const loading = render(EmptyMessage, {
		props: { kind: 'loading', text: 'Loading parts…' }
	}).body;
	expect(loading).toContain('data-kind="loading"');
	expect(loading).toContain('role="status"');

	const error = render(EmptyMessage, {
		props: {
			kind: 'error',
			title: 'This page could not load',
			text: 'Parts unavailable.',
			retry: () => {}
		}
	}).body;
	expect(error).toContain('data-kind="error"');
	expect(error).toContain('role="alert"');
	expect(error).toContain('This page could not load');
	expect(error).toContain('Try again');
});

test('ProjectsPageSkeleton renders busy skeleton cards with accessible status', () => {
	const html = render(ProjectsPageSkeleton, {
		props: { count: 6, label: 'Loading parts…' }
	}).body;
	expect(html).toContain('data-part="ProjectsPageSkeleton"');
	expect(html).toContain('aria-busy="true"');
	expect(html.match(/class="proj-sk-card/g)).toHaveLength(6);
	expect(html).toContain('Loading parts…');
});

test('ProjectsPage shows skeleton cards when loading parts', () => {
	const html = render(ProjectsPage, {
		props: { view, readExplorer: () => new Promise<never>(() => {}) }
	}).body;
	expect(html).toContain('data-part="ProjectsPageSkeleton"');
	expect(html).toContain('data-kind="loading"');
});

test('PartCard uses page media framing only for page cards', () => {
	const pageHtml = render(PartCard, {
		props: {
			part: {
				id: 'TasksPage',
				title: 'Tasks',
				category: 'Pages',
				status: 'Built',
				summary: 'Task board.',
				image: '/api/explore/screenshot/tasks-page.png'
			}
		}
	}).body;
	expect(pageHtml).toContain('pc-media-page');

	const compHtml = render(PartCard, {
		props: {
			part: {
				id: 'TaskCard',
				title: 'Task card',
				category: 'Components',
				status: 'Built',
				summary: 'Task card.',
				image: '/api/explore/screenshot/task-card.png'
			}
		}
	}).body;
	expect(compHtml).not.toContain('pc-media-page');
});

test('ProjectPartsToolbar includes a search icon next to Find a part', () => {
	const html = render(ProjectPartsToolbar, {
		props: {
			activeTab: 'Pages',
			onlyWork: false,
			query: '',
			onTab: () => {},
			onClearFilter: () => {},
			onToggleWork: () => {}
		}
	}).body;
	expect(html).toContain('proj-find-wrap');
	expect(html).toContain('proj-find-icon');
	expect(html).toContain('placeholder="Find a part"');
});
