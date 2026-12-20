import { existsSync, readFileSync } from 'node:fs';
import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubProjectFactoriesPage from '../../../src/built/pages/HubProjectFactoriesPage.svelte';
import { readLiveProjectParts } from '../../../src/lib/explorer/readLiveProjectParts';

test('readLiveProjectParts reads live domain factories, excludes legacy page factories, and links Used by', () => {
	const snapshot = readLiveProjectParts(process.cwd(), 'Harness');
	expect(snapshot.source).toBe('live');
	const names = snapshot.factories.map((f) => f.name);
	expect(names).toContain('ExplorerFactory');
	expect(names).toContain('TasksFactory');
	expect(names).toContain('FeedbackFactory');
	expect(names).toContain('UIBuildFactory');
	expect(names.some((n) => /^Hub[A-Z].*PageFactory$|^HubPagesShellFactory$/.test(n))).toBe(false);

	const explorer = snapshot.factories.find((f) => f.name === 'ExplorerFactory')!;
	expect(explorer.status).toBe('Complete');
	expect(explorer.usedBy).toContain('HubProjectFactoriesPage');
	expect(snapshot.factories.filter((f) => f.usedBy.length === 0)).toEqual([]);
	expect(snapshot.factories.filter((f) => f.status !== 'Complete')).toEqual([]);
	expect(snapshot.counts.completeFactories).toBe(snapshot.counts.factories);
	expect(snapshot.components.filter((c) => c.usedBy.length === 0)).toEqual([]);
	expect(snapshot.components.some((c) => c.name === 'FeedbackWidget')).toBe(false);
	expect(snapshot.components.flatMap((c) => c.usedBy)).not.toContain('/explore');
});

test('HubProjectFactoriesPage renders Hub operations and Build pipeline sections with counts and Used by', () => {
	const snapshot = readLiveProjectParts(process.cwd(), 'Harness');
	const { body } = render(HubProjectFactoriesPage, {
		props: { project: snapshot.project, factories: snapshot.factories }
	});
	expect(body).toContain('Factories');
	expect(body).toContain('Hub operations');
	expect(body).toContain('Build pipeline');
	expect(body).toContain('ExplorerFactory');
	expect(body).toContain('TasksFactory');
	expect(body).toContain('Used by: HubTasksDuetPage');
});

test('the Hub has one workspace and no standalone legacy or demo screens', () => {
	const routes = new URL('../../../src/routes/', import.meta.url);
	for (const path of [
		'(accounts-access)/devices',
		'x-feed',
		'tracker-overview',
		'explore',
		'invite/[projectId]/[invitationId]',
		'projects/[projectId]/harness/[...path]',
		'projects/[projectId]/members',
		'projects/[projectId]/designs/[[canvas]]'
	]) {
		expect(existsSync(new URL(path + '/+page.svelte', routes)), path).toBe(false);
	}
	for (const page of ['projects', 'settings', 'tasks', 'reminders']) {
		const route = readFileSync(new URL(page + '/+page.svelte', routes), 'utf8');
		expect(route).toContain('<HubRootPage defaultPage="' + page + '"');
		expect(route).not.toContain('demo');
	}
});
