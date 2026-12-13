import { drawHubFixture } from './support/factories/factoryRunFixture';
import { expect, test } from 'vitest';
import { executeAiVisionReview } from '../output/built-factories/UIDesignFactory/steps/ai-vision-review/ai-vision-review';
import { executeDrawDesktopArtboard } from '../output/built-factories/UIDesignFactory/steps/draw-desktop-artboard/draw-desktop-artboard';
import { executePublishDesign } from '../output/built-factories/UIDesignFactory/steps/publish-design/publish-design';
import { executeSaveRunJson } from '../output/built-factories/UIDesignFactory/steps/save-run-json/save-run-json';
import { executeFindRework } from '../output/built-factories/UIPlanFactory/steps/find-rework/find-rework';
import { executePlanSections } from '../output/built-factories/UIPlanFactory/steps/plan-sections/plan-sections';
import { executeSavePlan } from '../output/built-factories/UIPlanFactory/steps/save-plan/save-plan';
import { executePublishAndPostReview } from '../output/built-factories/UIPlanFactory/steps/publish-and-post-review/publish-and-post-review';
import planSectionsSamples from '../output/built-factories/UIPlanFactory/steps/plan-sections/samples.json';
import freshEmberReply from './support/fixtures/ui-plan-ember-rejected-sections.json';

test('#1577: UIDesignFactory ai-vision-review returns non-clean report for redraw-problem-layouts', async () => {
	const result = await executeAiVisionReview(
		{
			'rendered-artboards': [{ title: 'NeedsYou Desktop', device: 'desktop' }],
			'structural-problems': ['overflow at 390px']
		},
		{
			tools: {},
			model: async () => ({
				'self-check-report': {
					status: 'failed',
					passed: false,
					clean: false,
					issues: ['overflow at 390px']
				}
			})
		}
	);
	const report = result['self-check-report'] as Record<string, unknown>;
	expect(report.passed).toBe(false);
	expect(report.issues).toEqual(['overflow at 390px']);
});

test('#1585: UIDesignFactory draw-desktop prompt uses requested page/canvas, not pricing cards', async () => {
	let capturedPrompt = '';
	await executeDrawDesktopArtboard(
		{
			'loaded-assets': { 'page-name': 'NeedsYou', 'canvas-name': 'needs-you' },
			'review-feedback': '',
			'previous-commit': 'HEAD',
			'validated-request': { 'page-name': 'NeedsYou', 'canvas-name': 'needs-you' }
		},
		{
			tools: {},
			model: async ({ prompt }) => {
				capturedPrompt = prompt;
				return {
					'desktop-artboard': 'NeedsYou desktop',
					'desktop-html': '<!doctype html><html><body><main>NeedsYou</main></body></html>'
				};
			}
		}
	);
	expect(capturedPrompt).toContain('NeedsYou');
	expect(capturedPrompt).toContain('needs-you');
	expect(capturedPrompt.toLowerCase()).not.toContain('pricing cards');
	const { boards, prompts, check } = await drawHubFixture(
		'NeedsYou',
		'<main><h1>Needs you</h1></main>'
	);
	expect.soft(check?.status).toBe('passed');
	expect(boards).toHaveLength(3);
	for (const board of boards) {
		expect.soft(board).toContain('data-brand-mark="modular-h"');
		expect.soft(board).toContain('class="hs-sidebar"');
		expect.soft(board).toContain('class="hs-tabbar"');
		expect.soft(board).toContain('Scheduled');
		expect.soft(board.includes('.hs-sidebar .hs-nav-label:only-child{position:static')).toBe(true);
		expect.soft(board).toContain('class="hh-account-name">Account</span>');
		expect.soft(board).toContain('class="hs-content design-page"');
	}
	for (const prompt of prompts) expect.soft(prompt).toContain('--hx-color-surface');
	const broken = await drawHubFixture('Tasks', '<main></main>');
	expect(broken.check?.status).toBe('failed');
});

test('#1585: UIDesignFactory save-run-json writes run.json and HTML artifacts via fs:write', async () => {
	const written: string[] = [];
	await executeSaveRunJson(
		{
			'canvas-name': 'needs-you',
			'self-check-report': { status: 'clean', passed: true, clean: true, issues: [] },
			'rendered-artboards': [{ title: 'NeedsYou Desktop', checksum: 'abc' }],
			'revised-artboards': [],
			'revised-html': '<!doctype html><html><body><main>NeedsYou</main></body></html>',
			'desktop-html': '<!doctype html><html><body><main>Desktop</main></body></html>'
		},
		{
			fs: async (_action, req) => {
				written.push(String(req.path));
				return { ok: true, path: req.path };
			}
		}
	);
	expect(written).toContain('run.json');
	expect(written).toContain('design/needs-you.html');
	expect(written).toContain('design/needs-you-desktop.html');
});

test('#1585: UIDesignFactory publish-design honors no-publish and empty revised-artboards', async () => {
	let gitCalled = false;
	const res = await executePublishDesign(
		{
			'no-publish': true,
			'run-json': {
				status: 'saved',
				'self-check-status': 'clean',
				'effective-artboards': [{ title: 'NeedsYou Desktop', width: 1440, height: 900 }]
			},
			'revised-artboards': [],
			'revised-html': '<!doctype html><html><body><main>NeedsYou</main></body></html>'
		},
		{
			git: async () => {
				gitCalled = true;
				return { commit: 'abc' };
			},
			tracker: async () => ({ ok: true })
		}
	);
	expect(gitCalled).toBe(false);
	expect(res['published-commit']).toBe('no-publish');
});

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

test('UIPlanFactory publish-and-post-review honors no-publish without marks or git/tracker calls', async () => {
	const mustNotCall = async () => {
		throw new Error('must not be called when no-publish');
	};
	const deps = {
		'git.commit': mustNotCall,
		'git.push-build-plans': mustNotCall,
		'git.push-registry': mustNotCall,
		'tracker.flag-review': mustNotCall
	};
	for (const flag of ['no-publish', '--no-publish']) {
		const res = await executePublishAndPostReview(
			{ [flag]: true, 'plan.txt': 'Tasks plan', 'plan.md': '# Tasks' },
			deps
		);
		expect(res['local commit']).toBe('no-publish');
		const published = res['publish result with non-fatal mark/post warnings'] as Record<
			string,
			unknown
		>;
		expect(published).toMatchObject({ ok: true, status: 'no-publish', published: false });
	}
});

test('UIPlanFactory publish-and-post-review derives marks from plan-shared output', async () => {
	const res = await executePublishAndPostReview(
		{
			'plan.txt': 'Tasks plan',
			'plan.md': '# Tasks',
			'check.json': { status: 'passed' },
			'run.json': { name: 'Tasks', trackerItem: 'fmpprv', status: 'completed' },
			'plan-shared output: shared components': [{ name: 'Card' }, { name: 'Pill' }]
		},
		{
			'git.commit': async () => ({ commit: 'abc123' }),
			'git.push-build-plans': async () => ({ ok: true, ref: 'refs/harness/build-plans/abc123' }),
			'git.push-registry': async () => ({ ok: true, ref: 'refs/heads/harness/registry' }),
			'tracker.flag-review': async () => ({ ok: true, item: 'fmpprv' })
		}
	);
	expect(res['local commit']).toBe('abc123');
	const published = res['publish result with non-fatal mark/post warnings'] as Record<
		string,
		unknown
	>;
	expect(published).toMatchObject({ ok: true, status: 'published', commit: 'abc123' });
});

test('UIPlanFactory publish-and-post-review still refuses when no marks exist anywhere', async () => {
	await expect(
		executePublishAndPostReview(
			{
				'plan.txt': 'Tasks plan',
				'plan.md': '# Tasks',
				'check.json': { status: 'passed' },
				'run.json': { name: 'Tasks' }
			},
			{
				'git.commit': async () => ({ commit: 'abc123' }),
				'git.push-build-plans': async () => ({ ok: true }),
				'git.push-registry': async () => ({ ok: true }),
				'tracker.flag-review': async () => ({ ok: true })
			}
		)
	).rejects.toThrow('missing shared component marks');
});
