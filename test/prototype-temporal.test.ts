import { expect, it, vi } from 'vitest';
import { createPrototype } from '../src/commands/planning-collaboration/design-command/prototypeRun';
import { prototypeHtml } from '../src/commands/planning-collaboration/design-command/prototypeView';

const call = vi.hoisted(() => vi.fn());
vi.mock(
	'../src/commands/development-tooling/factory-command/factoryRunModel',
	async (original) => ({ ...(await original<object>()), liveModelCaller: () => call })
);
const line = { state: 'Calling', who: 'host' as const, text: 'Ready for the morning walk?' };
const scenario = {
	kind: 'call',
	title: 'Morning',
	host: 'Nudge',
	guest: 'Mae',
	steps: [line],
	prompt: 'What happens?',
	branches: ['Yes', 'Later'].map((label) => ({
		label,
		steps: [{ ...line, who: 'guest', state: 'Reply', text: label }],
		outcome: label
	}))
};
const card = {
	title: 'Walk',
	project: 'Home',
	meta: '8am',
	detail: 'Morning walk',
	action: 'Review'
};
const page = {
	id: 'calls',
	title: 'Sample calls',
	subtitle: 'Today',
	layout: 'list' as const,
	sections: [{ title: 'Walk', records: [card] }],
	timeline: [scenario]
};
const part = {
	name: 'CallCard',
	inputs: 'call',
	outputs: 'open',
	errors: 'retry',
	responsibility: 'show call',
	reads: 'call',
	writes: 'none',
	sources: [],
	recommendation: 'add'
};
function reply(data: unknown) {
	call.mockResolvedValueOnce({ model: 'muse-ember-1.1', costUsd: 0, data });
}
function run(p = page) {
	reply({ title: 'Nudge', pages: [p] });
	reply({ needs: 'call', plan: { components: [part], app: [part], server: [part] } });
	return createPrototype(process.cwd(), 'Mock phone call');
}
it('reviews a branching call through the factory and plans the shared player', async () => {
	const result = await run();
	expect(result.plans.calls.components.map((c) => c.name)).toContain('Timeline');
	expect(prototypeHtml(result)).toContain('data-temporal-design="calls"');
});

it('reviews dialogue-only changes, video pages and static pages across versions', async () => {
	const { bundleSchema, revision } =
		await import('../src/commands/planning-collaboration/design-command/prototypeSchema');
	const first = await run();
	const { revision: firstHash, ...firstData } = first;
	expect(revision(firstData)).toBe(firstHash);
	expect(bundleSchema.parse(JSON.parse(JSON.stringify(first, null, 2))).parent).toBeNull();
	const revised = { ...scenario, prompt: 'Answer the reminder?' };
	reply({ title: 'Nudge', pages: [{ ...page, timeline: [revised] }] });
	reply({ needs: 'call', plan: { components: [part], app: [part], server: [part] } });
	const second = await createPrototype(process.cwd(), 'Edit prompt', first);
	expect(second.parent).toBe(first.revision);
	expect(second.changedPageIds).toEqual(['calls']);
	expect(second.revision).not.toBe(first.revision);
	const video = {
		...scenario,
		kind: 'video' as const,
		steps: [
			{ state: 'Intro', who: 'event' as const, text: 'Starts', at: 1, dur: 2 },
			{
				state: 'Hold',
				who: 'host' as const,
				text: 'Pause',
				at: 3,
				dur: 2,
				hold: true,
				overlay: 'Tip'
			}
		]
	};
	reply({ title: 'Nudge', pages: [{ ...page, id: 'lesson', title: 'Lesson', timeline: [video] }] });
	reply({ needs: 'lesson', plan: { components: [part], app: [part], server: [part], reuse: [] } });
	const third = await createPrototype(process.cwd(), 'Add video lesson', second);
	expect(third.parent).toBe(second.revision);
	expect(third.plans.calls).toEqual(second.plans.calls);
	const html = prototypeHtml(third);
	expect(html.match(/data-temporal-design="calls"/g)).toHaveLength(1);
	expect(html.match(/data-temporal-design="lesson"/g)).toHaveLength(1);
	reply({ title: 'Nudge', pages: [{ ...page, timeline: undefined, id: 'home', title: 'Home' }] });
	reply({ needs: 'home', plan: { components: [part], app: [part], server: [part], reuse: [] } });
	const fourth = await createPrototype(process.cwd(), 'Add home', third);
	expect(fourth.plans.calls).toEqual(third.plans.calls);
	expect(fourth.plans.home.components).toEqual([part]);
	expect(prototypeHtml(fourth).match(/data-temporal-design="calls"/g)).toHaveLength(1);
});

it('rejects incomplete playback, unsupported speakers, unsafe dialogue and unbranched timelines', async () => {
	const { pageSchema } =
		await import('../src/commands/planning-collaboration/design-command/prototypeSchema');
	for (const broken of [
		{ steps: [{ ...line, who: 'missing' }] },
		{ steps: [{ ...line, text: '</script>' }] },
		{ branches: scenario.branches.slice(1) },
		{ steps: [{ ...line, state: '' }] }
	]) {
		expect(pageSchema.safeParse({ ...page, timeline: [{ ...scenario, ...broken }] }).success).toBe(
			false
		);
	}
	reply({ title: 'Nudge', pages: [{ ...page, timeline: undefined }] });
	await expect(createPrototype(process.cwd(), 'Play a video')).rejects.toThrow('playable timeline');
});

it('keeps the timeline player out of a static record list', async () => {
	reply({ title: 'Home', pages: [{ ...page, title: 'Home', timeline: undefined }] });
	reply({ needs: 'list', plan: { components: [part], app: [part], server: [part] } });
	const result = await createPrototype(process.cwd(), 'Static list');
	expect(prototypeHtml(result)).not.toContain('TimelinePlayer');
	expect(result.plans.calls.components).toEqual([part]);
});

it('distinguishes temporal requests from static terminology', async () => {
	const { requiresPlayback } =
		await import('../src/commands/planning-collaboration/design-command/prototypeTemporal');
	for (const request of [
		'Show a video',
		'Phone call',
		'Agent chat',
		'Conversation',
		'Changes over time',
		'Timed sequence',
		'Voicemail',
		'Screen recording',
		'Role-play'
	])
		expect(requiresPlayback(request)).toBe(true);
	for (const request of [
		'API calls',
		'function call',
		'call to action',
		'Static only video list',
		'Without playback',
		'No timeline',
		'Remove the player from chat'
	])
		expect(requiresPlayback(request)).toBe(false);
});

it('converts video timelines with event steps, hold flags, overlays and duration', async () => {
	const { conversations } =
		await import('../src/commands/planning-collaboration/design-command/prototypeTemporal');
	const video = {
		...scenario,
		kind: 'video' as const,
		steps: [
			{ state: 'Intro', who: 'event' as const, text: 'Starts', at: 1, dur: 2 },
			{
				state: 'Hold',
				who: 'host' as const,
				text: 'Read card',
				at: 3,
				dur: 4,
				hold: true,
				overlay: 'Card'
			}
		],
		branches: [
			{ label: 'Short', steps: [{ ...line, at: 3, dur: 2 }], outcome: 'Done short' },
			{ label: 'Long', steps: [{ ...line, at: 5, dur: 6 }], outcome: 'Done long' }
		]
	};
	const converted = conversations({ ...page, timeline: [video] });
	expect(converted?.[0].media).toEqual({ kind: 'mock', duration: 11 });
	expect(converted?.[0].segments.opening.steps[0].who).toBeUndefined();
	expect(converted?.[0].segments.opening.steps[1]).toMatchObject({
		hold: true,
		overlays: ['Card']
	});
});
