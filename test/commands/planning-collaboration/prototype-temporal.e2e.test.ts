import { chromium } from 'playwright';
import { expect, it } from 'vitest';
import { prototypeHtml } from '../../../src/commands/planning-collaboration/design-command/prototypeView';
import { bundleSchema } from '../../../src/commands/planning-collaboration/design-command/prototypeSchema';

const card = {
	title: 'Lesson',
	project: 'Studio',
	meta: 'Today',
	detail: 'Learn a word',
	action: 'Open'
};
const part = {
	name: 'Timeline',
	inputs: 'session',
	outputs: 'choice',
	errors: 'retry',
	responsibility: 'play',
	reads: 'steps',
	writes: 'none',
	sources: [],
	recommendation: 'reuse'
};
const plan = { components: [part], app: [part], server: [part] };
const step = { who: 'host', state: 'Watching', text: 'Hello', at: 5, dur: 2 };
const video = {
	kind: 'video',
	title: 'Greeting',
	host: 'Tutor',
	guest: 'Learner',
	steps: [
		step,
		{ ...step, at: 7, state: 'Reading', text: 'A greeting', hold: true, overlay: 'Word card' }
	],
	prompt: 'Replay?',
	branches: ['Repeat', 'Continue'].map((label, index) => ({
		label,
		steps: [{ ...step, at: index ? 8 : 5, text: label }],
		outcome: label
	}))
};
const page = {
	id: 'lesson',
	layout: 'list',
	title: 'Lesson',
	subtitle: 'Greeting',
	sections: [{ title: 'Words', records: [card] }],
	timeline: [video]
};
const bundle = bundleSchema.parse({
	version: 1,
	revision: 'test',
	parent: null,
	model: 'test',
	planner: 'test',
	changedPageIds: ['lesson'],
	design: {
		title: 'Studio',
		pages: [{ ...page, id: 'home', title: 'Home', timeline: undefined }, page]
	},
	plans: { lesson: plan, home: plan }
});

it('plays the packaged player offline, reverses overlays, changes paths and unmounts on navigation', async () => {
	const browser = await chromium.launch();
	try {
		const p = await browser.newPage({
			viewport: { width: 390, height: 844 },
			reducedMotion: 'reduce'
		});
		p.setDefaultTimeout(2500);
		const errors: string[] = [];
		p.on('pageerror', (e) => errors.push(e.message));
		p.on('request', (r) => errors.push(r.url()));
		await p.setContent(prototypeHtml(bundle));
		const click = (name: string) =>
			p
				.locator('[data-tl=' + name + ']')
				.first()
				.click();
		const text = (selector: string) => p.locator('.scene .' + selector).textContent();
		await click('next');
		expect(await text('note')).toBe('Word card');
		expect(await text('stamp')).toBe('Paused · 0:07');
		await click('back');
		expect(await text('note')).toBe('');
		await click('next');
		await click('next');
		await click('pick');
		expect(await text('stamp')).toBe('Video · 0:05');
		await click('next');
		await p.locator('.tlp-ask [data-tl=reopen]').click();
		await p.locator('[data-tl=pick]').last().click();
		expect(await text('line')).toBe('Continue');
		await p.locator('#pages button').first().click();
		expect(await p.locator('.scene').count()).toBe(0);
		await p.locator('#pages button').last().click();
		expect(await text('line')).toBe('Hello');
		expect(errors).toEqual([]);
	} finally {
		await browser.close();
	}
}, 20000);
