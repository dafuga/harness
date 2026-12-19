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
	expect(snapshot.components.find((c) => c.name === 'FeedbackWidget')?.usedBy).toContain(
		'HubFeedbackOverlay'
	);
	expect(snapshot.components.find((c) => c.name === 'HubAppShell')?.usedBy).toEqual(
		expect.arrayContaining(['/explore', 'HubTasksRouteView'])
	);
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
