import { expect, it } from 'vitest';
import { readLastEnvironment, saveLastEnvironment } from '../../src/lib/factories/AppsFactory.last';
import {
	readLastCompared,
	saveLastCompared
} from '../../../reports/src/lib/projects-sessions/hub-home/CompareFactory.last';

it('keeps the last environment and compared version under their own keys', () => {
	const saved: Record<string, string> = {};
	const store = {
		getItem: (key: string) => saved[key] ?? null,
		setItem: (key: string, value: string) => void (saved[key] = value)
	};
	expect(readLastEnvironment('p', () => store)).toBeNull();
	saveLastEnvironment('p', 'staging', () => store);
	saveLastCompared('p', 'a/b', 'v2', store);
	expect(saved).toEqual({
		'harness.hub.lastEnvironment.p': 'staging',
		'harness.hub.lastCompared.p/a%2Fb': 'v2'
	});
	expect(readLastEnvironment('p', () => store)).toBe('staging');
	expect(readLastCompared('p', 'a/b', store)).toBe('v2');
	expect(readLastCompared('p', 'other', store)).toBeNull();
});
