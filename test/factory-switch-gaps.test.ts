import { expect, test } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { executeLoadAndCapture } from '../output/built-factories/PlanFactory/steps/load-and-capture/load-and-capture';
import { executeRunTargetSteps } from '../output/built-factories/TestFactory/steps/run-target-steps/run-target-steps';
import { executeSaveRunJson } from '../output/built-factories/UIDesignFactory/steps/save-run-json/save-run-json';
import { executePlanSections } from '../output/built-factories/UIPlanFactory/steps/plan-sections/plan-sections';
import planSectionsSamples from '../output/built-factories/UIPlanFactory/steps/plan-sections/samples.json';
import freshEmberReply from './support/fixtures/ui-plan-ember-rejected-sections.json';
import { executeSavePlan } from '../output/built-factories/UIPlanFactory/steps/save-plan/save-plan';
import {
	runTargetFactoryAction,
	sshDcnuc3Action,
	testerRunAction
} from '../src/commands/development-tooling/factory-command/factoryRunHostTools';

const ROOT = process.cwd();

async function expectErr(fn: () => Promise<unknown>, snippet: string): Promise<void> {
	let caught: unknown;
	try {
		await fn();
	} catch (err) {
		caught = err;
	}
	expect(caught instanceof Error ? caught.message : String(caught)).toContain(snippet);
}

function writeBrokenSeamFixture(dir: string): string {
	const specDir = join(dir, 'designs', 'factories', 'SeamBreakFactory');
	const s1 = join(dir, 'output', 'built-factories', 'SeamBreakFactory', 'steps', 'produce');
	const s2 = join(dir, 'output', 'built-factories', 'SeamBreakFactory', 'steps', 'consume');
	for (const p of [specDir, s1, s2]) mkdirSync(p, { recursive: true });
	const specPath = join(specDir, 'factory.json');
	writeFileSync(
		specPath,
		JSON.stringify({
			schemaVersion: 1,
			name: 'SeamBreakFactory',
			steps: [
				{ id: 'produce', kind: 'code', placement: 'server', inputs: [], outputs: ['expectedKey'] },
				{ id: 'consume', kind: 'code', placement: 'server', inputs: ['expectedKey'], outputs: ['done'] }
			],
			flows: [{ name: 'default', steps: ['produce', 'consume'] }]
		})
	);
	writeFileSync(join(s1, 'produce.ts'), 'export async function executeProduce() { return { wrongKey: 1 }; }\n');
	writeFileSync(
		join(s2, 'consume.ts'),
		'export async function executeConsume(i: Record<string, unknown>) { if (!i.expectedKey) { const e = new Error("missing expectedKey") as Error & { code: string }; e.code = "SEAM_BROKEN"; throw e; } return { done: true }; }\n'
	);
	return specPath;
}

test('#1564: TestFactory delegates real factory contracts to run-target-factory', async () => {
	const calls: Array<{ action: string; request: Record<string, unknown> }> = [];
	const result = await executeRunTargetSteps(
		{
			targetContract: {
				schemaVersion: 1,
				name: 'DesignFactory',
				path: 'designs/factories/DesignFactory/factory.json',
				steps: [{ id: 'validate-inputs', kind: 'code', placement: 'server' }],
				flows: [{ name: 'default', steps: ['validate-inputs'] }]
			},
			sampleInput: { name: 'DemoFactory' },
			environmentGuard: { mode: 'mock', refusePaidCalls: true, ready: true }
		},
		{
			'read-target-files': async () => ({ content: '{}' }),
			'run-target-factory': async (action, request) => {
				calls.push({ action, request });
				return {
					ok: true,
					stepResults: [{ id: 'validate-inputs', status: 'passed', outputs: ['validated'] }],
					targetOutputs: { factory: 'DesignFactory', status: 'passed', paidCalls: 0 }
				};
			}
		}
	);
	expect(calls).toHaveLength(1);
	expect(calls[0]?.request.name).toBe('DesignFactory');
	expect((result.targetOutputs as Record<string, unknown>).factory).toBe('DesignFactory');
});

test('#1564: runTargetFactoryAction executes real built DesignFactory steps', async () => {
	const outDir = mkdtempSync(join(tmpdir(), 'harness-testfactory-real-'));
	try {
		const res = await runTargetFactoryAction(ROOT, outDir, {
			name: 'DesignFactory',
			mock: true,
			inputs: {
				name: 'DemoFactory',
				goal: 'Name: DemoFactory\nPurpose: Test.\nInputs: x.\nSteps: a, b.\nGuards: mock.\nOutput: json.',
				trackerItem: '7vekt3'
			}
		});
		expect(res.ok).toBe(true);
		expect(res.paidCalls).toBe(0);
		expect((res.stepResults as unknown[]).length).toBeGreaterThan(0);
	} finally {
		rmSync(outDir, { recursive: true, force: true });
	}
});

test('#1564: TestFactory FAILS when a fixture factory has a planted seam mismatch', async () => {
	const dir = mkdtempSync(join(tmpdir(), 'harness-planted-seam-'));
	try {
		const specPath = writeBrokenSeamFixture(dir);
		await expectErr(
			() =>
				executeRunTargetSteps(
					{
						targetContract: {
							schemaVersion: 1,
							name: 'SeamBreakFactory',
							path: specPath,
							steps: [{ id: 'produce', kind: 'code' }, { id: 'consume', kind: 'code' }],
							flows: [{ name: 'default', steps: ['produce', 'consume'] }]
						},
						sampleInput: {},
						environmentGuard: { mode: 'mock', refusePaidCalls: true, ready: true, failurePolicy: 'stop' }
					},
					{
						'read-target-files': async () => ({ content: '{}' }),
						'run-target-factory': (_a, req) => runTargetFactoryAction(dir, join(dir, 'out'), req)
					}
				),
			'missing expectedKey'
		);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test('#1570: UIDesignFactory save-run-json passes original artboards through on 0 redraws', async () => {
	const result = await executeSaveRunJson({
		'self-check-report': { status: 'clean', passed: true, clean: true, issues: [] },
		'rendered-artboards': [{ title: 'Home Desktop', checksum: 'abc123' }],
		'revised-artboards': [],
		'revised-html': '<!doctype html><html><body><main>Clean</main></body></html>'
	});
	const runJson = result['run-json'] as Record<string, unknown>;
	expect((runJson.counts as Record<string, number>)['revised-artboards']).toBe(0);
	expect(runJson['effective-artboards']).toEqual([{ title: 'Home Desktop', checksum: 'abc123' }]);
});

test('#1571: UIPlanFactory plan-sections catches plain prose output with E_CHECK_FAILED', async () => {
	await expectErr(
		() =>
			executePlanSections(
				{
					'infer-data output': { items: ['tasks'] },
					'artboard context': { approved: true, name: 'hub-home' },
					'DOM element inventory': ['header', 'main']
				},
				{
					ai: { call: async () => ({}) },
					tools: {},
					model: async () => ({ 'plan-sections output: page main sections': '1. Header prose' })
				}
			),
		'not plain prose'
	);
});

// Checked-in legacy replay ("plan-sections:ai-success" in plan-sections/samples.json):
// the original live receipt recorded output keys and the save-plan rejection but never stored values.
// The fresh fixture is the exact pre-fix live Ember reply, saved unchanged.
const replayScenario = (planSectionsSamples as unknown as Record<string, Record<string, unknown>>)[
	'plan-sections:ai-success'
] as Record<string, unknown>;
const replayReply = (replayScenario['$model'] as Record<string, unknown>)['reply'] as Record<
	string,
	unknown
>;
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
			model: async () => reply as Record<string, unknown>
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

test('#1572: testerRunAction executes real commands and sshDcnuc3Action validates request', async () => {
	const outDir = mkdtempSync(join(tmpdir(), 'harness-tester-real-'));
	try {
		expect((await testerRunAction(ROOT, outDir, { command: 'echo ok' })).passed).toBe(true);
		expect((await testerRunAction(ROOT, outDir, { command: 'exit 1' })).passed).toBe(false);
		expect(() => sshDcnuc3Action(ROOT, {})).toThrow('E_BAD_ACTION_REQUEST');
	} finally {
		rmSync(outDir, { recursive: true, force: true });
	}
});

test('#1572: PlanFactory load-and-capture captures real sibling HTML', async () => {
	const capturedHtml: string[] = [];
	const res = await executeLoadAndCapture(
		{
			'validated-inputs': { 'design-ref': 'designs/pages/hub-home/design.md', 'plan-name': 'hub-home', approved: true },
			'review-item': 'rev-1',
			'rework-feedback': ''
		},
		{
			'read-design': async (_a, req) => {
				const p = String(req.path);
				if (p.endsWith('design.md')) return { content: '# Hub Home\n## Artboards\n- Desktop\n## Library\n- Card' };
				if (p.endsWith('artboards.html')) return { content: '<!doctype html><html><body><main>REAL ARTBOARD</main></body></html>' };
				if (p.endsWith('library.html')) return { content: '<!doctype html><html><body><main>REAL LIBRARY</main></body></html>' };
				throw new Error('ENOENT');
			},
			'playwright-capture': async (_a, req) => {
				capturedHtml.push(String(req.html));
				return { png: 'ZmFrZQ==', format: 'png' };
			}
		}
	);
	expect(capturedHtml[0]).toContain('REAL ARTBOARD');
	expect(capturedHtml[1]).toContain('REAL LIBRARY');
	expect((res['artboard-captures'] as Array<Record<string, unknown>>)[0]?.captureSource).toBe('real');
});
