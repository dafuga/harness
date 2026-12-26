import { expect, test } from 'vitest';
import { executeFindRework } from '../output/built-factories/UIPlanFactory/steps/find-rework/find-rework';
import { executePlanSections } from '../output/built-factories/UIPlanFactory/steps/plan-sections/plan-sections';
import { executeSavePlan } from '../output/built-factories/UIPlanFactory/steps/save-plan/save-plan';
import planSectionsSamples from '../output/built-factories/UIPlanFactory/steps/plan-sections/samples.json';
import freshEmberReply from './support/fixtures/ui-plan-ember-rejected-sections.json';

test('#1578: UIPlanFactory find-rework allows --mock: false without throwing DISALLOWED_FLAG', async () => {
	const res = await executeFindRework(
		{ 'validated target name': 'needs-you', '--mock': false },
		{ 'tracker.read-review': async () => ({ content: 'Review plan: needs-you' }) }
	);
	expect(res).toHaveProperty('latest plan review item');
});

// Legacy replay at 1a87106aaf ("plan-sections:ai-success" in plan-sections/samples.json):
// the original live receipt recorded output keys and the save-plan rejection but never stored values.
// The fresh fixture is the exact pre-fix live Ember reply, saved unchanged.
const replayScenario = planSectionsSamples['plan-sections:ai-success'];
const replayReply = {
	'plan-sections output: page main sections':
		'1. Header / global navigation - Aurora Bikes logo, primary links (Bikes, Accessories, Support), and a test-ride call to action.\n2. Hero - Trail X1 headline, price-from line, hero product imagery, and primary test-ride booking button.\n3. Key benefits strip - battery range, motor power, and weight highlights in three columns.\n4. Product story sections - alternating image-and-text blocks for motor, battery, and trail handling.\n5. Specifications summary - concise spec table with a link to full details.\n6. Rider testimonials - three short quotes with rider names and locations.\n7. Test-ride booking - booking form with location and date fields and reassurance copy.\n8. Footer - support links, company links, newsletter signup, and legal line.'
};
const replayProducerInput = {
	'infer-data output': replayScenario['infer-data output'],
	'artboard context': replayScenario['artboard context'],
	'DOM element inventory': replayScenario['DOM element inventory'],
	'rework feedback': replayScenario['rework feedback']
};

test.each([
	{
		name: 'checked-in replay',
		reply: replayReply,
		titles: [
			'Header / global navigation',
			'Hero',
			'Key benefits strip',
			'Product story sections',
			'Specifications summary',
			'Rider testimonials',
			'Test-ride booking',
			'Footer'
		],
		first: 'Aurora Bikes logo',
		later: 'booking form with location and date fields'
	},
	{
		name: 'fresh live Ember reply',
		reply: freshEmberReply,
		titles: [
			'Header',
			'Page introduction and remaining-count status',
			'Question cards',
			'Library picture'
		],
		first: 'Global banner for the approved Needs You Desktop artboard',
		later: 'div.library-picture containing img'
	}
])(
	'#1571: UIPlanFactory save-plan accepts post-#1549 aliased keys ($name)',
	async ({ reply, titles, first, later }) => {
		const producerResult = await executePlanSections(replayProducerInput, {
			ai: { call: async () => ({}) },
			tools: {},
			model: async () => reply
		});
		const sections = producerResult['plan-sections output: page main sections'] as Array<{
			title: string;
			content: string;
		}>;
		expect(sections).toHaveLength(titles.length);
		expect(sections.map((s) => s.title)).toEqual(titles);
		expect(sections[0]?.content).toContain(first);
		expect(
			sections
				.slice(1)
				.map((s) => s.content)
				.join('\n')
		).toContain(later);

		const written: string[] = [];
		const contents: string[] = [];
		const result = await executeSavePlan(
			{
				'validated target name': 'hub-home',
				'plan-sections output': producerResult['plan-sections output: page main sections'],
				'plan-shared output': [{ name: 'PageHeader', kind: 'component', description: 'Shared' }],
				'change-fit classification per part': { PageHeader: 'keep' },
				'shared library index': [{ name: 'PageHeader', path: 'shared/PageHeader' }],
				'repo modules index': [{ name: 'PageHeader', path: 'src/PageHeader.tsx' }]
			},
			{
				'filesystem.write-plan': async (_a, req) => {
					written.push(String(req.path));
					contents.push(String(req.content));
					return { ok: true, path: req.path };
				}
			}
		);
		expect(written).toHaveLength(2);
		expect(String(result['plan.md'])).toContain(titles[0]);
		for (const artifact of contents) {
			for (const title of titles) expect(artifact).toContain(title);
			expect(artifact).toContain(first);
			expect(artifact).toContain(later);
		}
	}
);
