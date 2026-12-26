import { expect, it } from 'vitest';
import { readProjectApps } from '../../../reports/src/lib/projects-sessions/hub-home/appViewerAdapter';
import {
	loadLastEnvironments,
	rememberEnvironment
} from '../../src/lib/factories/AppsFactory.last';
import {
	readLastComparison,
	recordLastComparison
} from '../../../reports/src/lib/projects-sessions/hub-home/CompareFactory';
import {
	keepLastCompared,
	loadLastCompared
} from '../../../reports/src/lib/projects-sessions/hub-home/CompareFactory.last';

function memory() {
	const saved: Record<string, string> = {};
	const store = {
		getItem: (key: string) => saved[key] ?? null,
		setItem: (key: string, value: string) => void (saved[key] = value)
	};
	return { saved, store };
}
const revision = { currentRevision: 'r1', expectedRevision: 'r1', authorized: true };

it('restores only a current, listed viewer selection across a reload', async () => {
	const { saved, store } = memory();
	rememberEnvironment('p', 'staging', 'r1', () => store);
	const read = (revision: string, names: string[], preferredEnvironment?: string) =>
		readProjectApps({
			projectId: 'p',
			preferredEnvironment,
			lastUsedStore: loadLastEnvironments(() => store),
			fetcher: async () =>
				Response.json({
					projectId: 'p',
					revision,
					environmentsInOrder: names.map((environment, order) => ({
						order,
						environment,
						address: null,
						version: 'v1',
						health: 'healthy',
						live: true,
						asleep: false,
						secureBrowser: false
					}))
				})
		});
	const names = ['production', 'staging'];
	const production = { ok: true, selectedEnvironmentId: 'production' };
	expect(await read('r1', names)).toMatchObject({ ok: true, selectedEnvironmentId: 'staging' });
	expect(await read('r2', names)).toMatchObject(production);
	expect(await read('r1', ['production'])).toMatchObject(production);
	expect(await read('r1', names, 'production')).toMatchObject(production);
	expect(Object.keys(saved)).toEqual(['harness.hub.lastEnvironment']);
	expect(loadLastEnvironments(() => store)).toEqual({
		p: { environmentId: 'staging', revision: 'r1' }
	});
	saved['harness.hub.lastEnvironment'] = '{"p":{"environmentId":1}}';
	expect(loadLastEnvironments(() => store)).toEqual({});
});

it('keeps the recorded comparison across a reload', () => {
	const { saved, store } = memory();
	const next = recordLastComparison(loadLastCompared(store), {
		...revision,
		projectId: 'p',
		subjectId: 's',
		leftKey: 'e:staging'
	}).store;
	expect(keepLastCompared(next, store)).toBe(true);
	expect(Object.keys(saved)).toEqual(['harness.hub.lastCompared']);
	expect(readLastComparison(loadLastCompared(store), 'p', 's')).toBe('e:staging');
	saved['harness.hub.lastCompared'] = 'not json';
	expect(loadLastCompared(store)).toEqual({});
});
