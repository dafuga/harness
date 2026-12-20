import { afterEach, expect, test, vi } from 'vitest';
import {
	timelineScenes,
	timelinePlayer,
	timelinePosition
} from '../../../src/lib/projects-sessions/hub-home/TimelinesFactory';
import {
	timelineLink,
	readTimeline
} from '../../../src/lib/projects-sessions/hub-home/planTimeline';
import type { HomePlan } from '../../../src/lib/projects-sessions/hub-home/hubHome.types';
const revision = 'c'.repeat(64);
const path =
	'/api/timelines/' +
	revision +
	'?projectId=a6196e55-8746-4bc5-bfeb-5e2c8771e241&commit=' +
	'a'.repeat(40);
const steps = [{ state: 'ring', text: 'Answer?', who: 'host', dur: 2, overlay: 'Notice' }];
const scene = {
	kind: 'call',
	title: 'Call',
	host: 'Agent',
	guest: 'Guest',
	steps,
	prompt: 'Answer?',
	branches: ['Yes', 'No'].map((label) => ({ label, outcome: label, steps }))
};
const scenes = timelineScenes({ pages: [{ id: 'call', timeline: [scene] }] });
function plan(url: string) {
	return { planning: { artifacts: { design: { pages: [{ links: [{ url }] }] } } } } as HomePlan;
}
afterEach(() => vi.unstubAllGlobals());
test('only requests a scoped same-origin timeline from a design link', async () => {
	const link = timelineLink(plan('https://fixture.invalid' + path));
	expect(link).toEqual({ revision, path });
	expect(timelineLink(plan('https://fixture.invalid' + path + '&commit=other'))).toBeNull();
	expect(timelineLink(plan('bad'))).toBeNull();
	const fetcher = vi.fn(async () =>
		Response.json({
			kind: 'temporal-design',
			revision,
			playerVersion: '1.0.0',
			conversations: scenes
		})
	);
	vi.stubGlobal('fetch', fetcher);
	expect(await readTimeline(link!, new AbortController().signal)).toEqual(scenes);
	expect(fetcher).toHaveBeenCalledWith(
		path,
		expect.objectContaining({ credentials: 'same-origin', redirect: 'error' })
	);
});
test('uses the shared clock for choices, ending changes and rewinding', () => {
	const c = scenes[0];
	expect(timelinePlayer.validate(c)).toEqual([]);
	expect(timelinePosition(c, undefined, 2)?.choice).toBeTruthy();
	expect(timelinePosition(c, 'option0', 4)?.ending).toBe('Yes');
	expect(timelinePosition(c, 'option1', 4)?.ending).toBe('No');
	expect(timelinePosition(c, 'option1', 0)?.index).toBe(0);
});
test.each(['wrong revision', 'newer player', 'invalid path'])('refuses %s', async (reason) => {
	const list = structuredClone(scenes);
	if (reason === 'invalid path') list[0].segments.opening.choice.options[0].to = 'missing';
	vi.stubGlobal('fetch', async () =>
		Response.json({
			kind: 'temporal-design',
			revision: reason === 'wrong revision' ? 'b'.repeat(64) : revision,
			playerVersion: reason === 'newer player' ? '2.0.0' : '1.0.0',
			conversations: list
		})
	);
	await expect(readTimeline({ revision, path }, new AbortController().signal)).rejects.toThrow();
});
