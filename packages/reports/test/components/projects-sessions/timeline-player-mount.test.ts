import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import TimelinePlayer from '../../../src/components/projects-sessions/hub-home/TimelinePlayer.svelte';
import { timelineScenes } from '../../../src/lib/projects-sessions/hub-home/TimelinesFactory';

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
