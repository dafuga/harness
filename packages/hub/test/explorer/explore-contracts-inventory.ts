import { expect } from 'vitest';
import type { readLiveProjectParts } from '../../src/lib/explorer/readLiveProjectParts';

export function checkInventory(snapshot: ReturnType<typeof readLiveProjectParts>) {
	expect(snapshot.counts.components, 'Current Hub component count').toBe(51);
	expect(snapshot.components.some((part) => part.name === 'FeedbackButton')).toBe(false);
	expect(snapshot.counts.factories).toBe(58);
	expect(snapshot.components.find((p) => p.name === 'AppShell')?.path).toContain('hub-home/');
	expect(
		snapshot.components.find((p) => p.name === 'TaskCard')?.contract?.inputs.length
	).toBeGreaterThan(0);
	expect(
		snapshot.factories.find((p) => p.name === 'SignInServerFactory')?.contract?.outputs
	).toContain('session');
	const listed = snapshot.factories.map((p) => p.name);
	expect(listed).toEqual(
		expect.arrayContaining([
			'FactoryPlanFactory',
			'FactoryBuildFactory',
			'UIPlanFactory',
			'UIBuildFactory'
		])
	);
	expect(listed).not.toEqual(expect.arrayContaining(['BuildFactory']));
	expect(listed).not.toEqual(expect.arrayContaining(['PlanFactory']));
	expect(snapshot.counts.pages, 'Current Hub page count').toBe(13);
	const pages =
		'Agents App Computers Home Plans Platforms Projects Prototype Schedules Settings SignIn Tasks Vault';
	expect(snapshot.pages.map((p) => p.name).sort()).toEqual(pages.split(' ').map((p) => p + 'Page'));
	expect(snapshot.components.filter((p) => p.status !== 'Source').map((p) => p.name)).toEqual([]);
	expect(snapshot.components.find((p) => p.name === 'SpeakButton')?.usedBy).toContain(
		'HubHomeComposer'
	);
	expect(snapshot.components.find((p) => p.name === 'LoadMeter')?.usedBy).toContain(
		'HubComputersPage'
	);
	expect(
		snapshot.pages.every(
			(p) =>
				p.captures?.length === 3 &&
				(p.name === 'ComputersPage'
					? p.path.endsWith('/HubComputersPage.svelte')
					: !p.path.includes('/built/'))
		)
	).toBe(true);
}
