import { expect, it } from 'vitest';
import {
	readTimelinePlace,
	saveTimelinePlace
} from '../../../src/lib/projects-sessions/hub-home/TimelinesFactory.place';

it('keeps the place and speed per design and ignores unusable values', () => {
	const saved: Record<string, string> = {};
	const store = {
		getItem: (key: string) => saved[key] ?? null,
		setItem: (key: string, value: string) => void (saved[key] = value)
	};
	const at = { scene: 'home-intro', time: 1200, speed: 1.5 };
	expect(saveTimelinePlace('p', 'd', at, store)).toBe(true);
	expect(Object.keys(saved)).toEqual(['harness.hub.timelinePlace.p/d']);
	expect(readTimelinePlace('p', 'd', store)).toEqual(at);
	expect(readTimelinePlace('p', 'other', store)).toBeNull();
	const branch = { ...at, path: ['yes'] };
	expect(saveTimelinePlace('p', 'd', branch, store)).toBe(true);
	expect(readTimelinePlace('p', 'd', store)).toEqual(branch);
	expect(readTimelinePlace('other', 'd', store)).toBeNull();
	expect(saveTimelinePlace('p', 'd', { ...at, speed: 0 }, store)).toBe(false);
	saved['harness.hub.timelinePlace.p/d'] = '{"scene":"a","time":-1,"speed":1}';
	expect(readTimelinePlace('p', 'd', store)).toBeNull();
});
