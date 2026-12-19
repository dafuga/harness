import { expect, it, vi } from 'vitest';
import { createPrototype } from '../src/commands/planning-collaboration/design-command/prototypeRun';
import { prototypeHtml } from '../src/commands/planning-collaboration/design-command/prototypeView';

const call = vi.hoisted(() => vi.fn());
vi.mock(
	'../src/commands/development-tooling/factory-command/factoryRunModel',
	async (original) => ({ ...(await original<object>()), liveModelCaller: () => call })
);
const line = { state: 'Calling', who: 'host', text: 'Ready for the morning walk?' };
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
	layout: 'list',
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

it('reviews dialogue-only changes and keeps other pages static', async () => {
	const first = await run();
	const revised = { ...scenario, prompt: 'Answer the reminder?' };
	reply({ title: 'Nudge', pages: [{ ...page, timeline: [revised] }] });
	reply({ needs: 'call', plan: { components: [part], app: [part], server: [part] } });
	const second = await createPrototype(process.cwd(), 'Edit prompt', first);
	expect(second.changedPageIds).toEqual(['calls']);
	expect(second.revision).not.toBe(first.revision);
	reply({ title: 'Nudge', pages: [{ ...page, timeline: undefined, id: 'home', title: 'Home' }] });
	reply({ needs: 'home', plan: { components: [part], app: [part], server: [part], reuse: [] } });
	const third = await createPrototype(process.cwd(), 'Add home', second);
	expect(third.plans.calls).toEqual(second.plans.calls);
	expect(third.plans.home.components).toEqual([part]);
	expect(prototypeHtml(third).match(/data-temporal-design="calls"/g)).toHaveLength(1);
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
		'Timed sequence'
	])
		expect(requiresPlayback(request)).toBe(true);
	for (const request of [
		'API calls',
		'call to action',
		'Static only video list',
		'Remove the player from chat'
	])
		expect(requiresPlayback(request)).toBe(false);
});
