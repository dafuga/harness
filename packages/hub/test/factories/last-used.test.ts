import { expect, it } from 'vitest';
import { recordLastUsedEnvironment } from '../../src/lib/factories/AppsFactory';
import {
	keepLastEnvironments,
	loadLastEnvironments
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

it('keeps the recorded environment across a reload', () => {
	const { saved, store } = memory();
	const next = recordLastUsedEnvironment(
		loadLastEnvironments(() => store),
		{
			...revision,
			projectId: 'p',
			environmentId: 'staging'
		}
	).store;
	expect(keepLastEnvironments(next, () => store)).toBe(true);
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
