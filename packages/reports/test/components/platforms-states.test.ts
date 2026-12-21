import { expect, test } from 'vitest';
import { render } from 'svelte/server';
import PlatformsPage from '../../src/components/projects-sessions/hub-home/PlatformsPage.svelte';
import {
	projectPlatforms,
	type Platform,
	type Placement
} from '../../src/lib/projects-sessions/hub-home/PlatformsFactory';
import type { ProjectPart } from '../../src/lib/projects-sessions/hub-home/ProjectsFactory';

const mk = (id: string, status: string): Platform => ({
	id,
	name: id,
	description: '',
	path: id,
	status,
	technology: id,
	version: null,
	build: null,
	recordedAt: null,
	adapters: []
});
const part = (id: string): ProjectPart => ({
	id,
	title: id,
	category: 'Pages',
	summary: '',
	status: 'Source'
});

test('platforms empty, loading and error states render distinctly', () => {
	const base = { rows: [] as Placement[], onOpen: () => {} };
	const empty = render(PlatformsPage, { props: { ...base, platforms: [] } }).body;
	expect(empty).toContain('No platforms yet.');
	expect(empty).toContain('data-kind="empty"');
	const loading = render(PlatformsPage, {
		props: { ...base, platforms: [], loading: true }
	}).body;
	expect(loading).toContain('data-state="loading"');
	expect(loading).toContain('aria-busy="true"');
	expect(loading).not.toContain('No platforms yet.');
	const error = render(PlatformsPage, {
		props: { ...base, platforms: [], error: 'Platforms unavailable.', onRetry: () => {} }
	}).body;
	expect(error).toContain('data-kind="error"');
	expect(error).toContain('Platforms unavailable.');
	expect(error).toContain('Try again');
	expect(error).not.toContain('No platforms yet.');
});

test('platform card status pills use warning for an update and ok when up to date', async () => {
	const platforms = [mk('ios', 'Update ready'), mk('web', 'Up to date')];
	const rows = await projectPlatforms(platforms, [part('HomePage')]);
	const html = render(PlatformsPage, {
		props: { platforms, rows, onOpen: () => {} }
	}).body;
	expect(html).toContain('data-tone="warn">Update ready<');
	expect(html).toContain('data-tone="ok">Up to date<');
});
