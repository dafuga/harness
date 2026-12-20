import { render } from 'svelte/server';
import { beforeEach, afterEach, expect, test, vi } from 'vitest';
import TimelineCard from '../../../src/components/projects-sessions/hub-home/TimelineCard.svelte';
import TimelinePlayer from '../../../src/components/projects-sessions/hub-home/TimelinePlayer.svelte';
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
const origin = 'https://fixture.invalid';
beforeEach(() => {
	vi.stubGlobal('location', new URL(origin));
});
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

test.each(['idea', 'detail', 'design', 'build'] as const)(
	'resolves a published %s attachment without inferring source from the plan',
	(stage) => {
		const attached = plan('bad');
		attached.planning = {
			promotions: [],
			artifacts: { [stage]: { links: [{ label: 'Timeline', url: origin + path }] } }
		};
		expect(timelineLink(attached)).toEqual({ revision, path });
	}
);

test('prefers the latest published stage and ignores image links', () => {
	const attached = plan(origin + path.replace(revision, 'b'.repeat(64)));
	attached.planning!.artifacts.build = {
		links: [
			{ label: 'Image', kind: 'image', url: origin + path.replace(revision, 'd'.repeat(64)) }
		],
		pages: [{ name: 'Call', links: [{ label: 'Conversation', url: origin + path }] }]
	};
	expect(timelineLink(attached)).toEqual({ revision, path });
});

test.each([
	'https://elsewhere.invalid' + path,
	origin + ':8443' + path,
	origin + path + '#another',
	origin + path.replace('/api/', '/unrelated/../api/'),
	origin + path.slice(0, -1),
	origin + path.replace('timelines', 'prototypes'),
	origin + path.replace(revision, 'latest')
])('rejects unrelated or incomplete attachment %s', (url) => {
	expect(timelineLink(plan(url))).toBeNull();
});

test('does not choose between conflicting revisions in a single stage', () => {
	const attached = plan(origin + path);
	attached.planning!.artifacts.design!.links = [
		{ label: 'Another', url: origin + path.replace(revision, 'b'.repeat(64)) }
	];
	expect(timelineLink(attached)).toBeNull();
});

test('TimelineCard omits missing or invalid links and shows loading for valid ones', () => {
	expect(render(TimelineCard, { props: { plan: {} as HomePlan } }).body).not.toContain(
		'timeline-card'
	);
	expect(render(TimelineCard, { props: { plan: plan('bad') } }).body).not.toContain(
		'timeline-card'
	);
	const html = render(TimelineCard, { props: { plan: plan(origin + path) } }).body;
	expect(html).toContain('data-harness-component="timeline-card"');
	expect(html).toContain('role="status"');
	expect(html).toContain('Loading timeline…');
});

test('TimelinePlayer guards empty and invalid scenes and renders valid mount target', () => {
	const empty = render(TimelinePlayer, { props: { scenes: [], start: '' } }).body;
	expect(empty).toContain('data-harness-component="timeline-player"');
	expect(empty).toContain('role="status"');
	expect(empty).toContain('No conversations available.');

	const broken = structuredClone(scenes);
	broken[0].segments.opening.choice.options[0].to = 'missing';
	const invalid = render(TimelinePlayer, { props: { scenes: broken, start: broken[0].id } }).body;
	expect(invalid).toContain('role="alert"');
	expect(invalid).toContain('Timeline unavailable.');

	const valid = render(TimelinePlayer, { props: { scenes, start: scenes[0].id } }).body;
	expect(valid).toContain('data-harness-component="timeline-player"');
	expect(valid).toMatch(/class="timeline\b/);
});
