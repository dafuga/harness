import { expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { executeLoadAndCapture } from '../output/built-factories/PlanFactory/steps/load-and-capture/load-and-capture';
import { executeRunTargetSteps } from '../output/built-factories/TestFactory/steps/run-target-steps/run-target-steps';
import { executeSaveRunJson } from '../output/built-factories/UIDesignFactory/steps/save-run-json/save-run-json';
import { executePlanSections } from '../output/built-factories/UIPlanFactory/steps/plan-sections/plan-sections';
import { executeSavePlan } from '../output/built-factories/UIPlanFactory/steps/save-plan/save-plan';
import {
	runTargetFactoryAction,
	sshDcnuc3Action,
	testerRunAction
} from '../src/commands/development-tooling/factory-command/factoryRunHostTools';

const ROOT = process.cwd();

async function expectErrorMessage(fn: () => Promise<unknown>, snippet: string): Promise<void> {
	let caught: unknown;
	try {
		await fn();
	} catch (err) {
		caught = err;
	}
	expect(caught instanceof Error ? caught.message : String(caught)).toContain(snippet);
}

test('#1564: TestFactory run-target-steps delegates real factory contracts to run-target-factory', async () => {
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

test('#1564: runTargetFactoryAction executes real built DesignFactory steps via runFactory', async () => {
	const outDir = mkdtempSync(join(tmpdir(), 'harness-testfactory-real-'));
	try {
		const res = await runTargetFactoryAction(ROOT, outDir, {
			name: 'DesignFactory',
			mock: true,
			inputs: {
				name: 'DemoFactory',
				goal: [
					'Name: DemoFactory',
					'Purpose: Build and verify a small deterministic workflow.',
					'Inputs: name, payload, and budget.',
					'Steps: validate inputs, transform payload, write output.',
					'Guards: zero paid calls in mock mode.',
					'Output: validated receipt JSON.'
				].join('\n'),
				trackerItem: '7vekt3'
			}
		});
		expect(res.ok).toBe(true);
		expect(res.paidCalls).toBe(0);
		const steps = res.stepResults as Array<{ id: string; status: string }>;
		expect(steps.length).toBeGreaterThan(0);
		expect(steps.every((s) => s.status === 'passed' || s.status === 'skipped')).toBe(true);
	} finally {
		rmSync(outDir, { recursive: true, force: true });
	}
});

test('#1564: TestFactory FAILS when a fixture factory has a planted real inter-step seam mismatch', async () => {
	const dir = mkdtempSync(join(tmpdir(), 'harness-planted-seam-'));
	try {
		const specDir = join(dir, 'designs', 'factories', 'SeamBreakFactory');
		const s1 = join(dir, 'output', 'built-factories', 'SeamBreakFactory', 'steps', 'produce');
		const s2 = join(dir, 'output', 'built-factories', 'SeamBreakFactory', 'steps', 'consume');
		for (const p of [specDir, s1, s2]) mkdirSync(p, { recursive: true });
		writeFileSync(
			join(specDir, 'factory.json'),
			JSON.stringify({
				schemaVersion: 1, name: 'SeamBreakFactory',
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
		await expectErrorMessage(
			() =>
				executeRunTargetSteps(
					{
						targetContract: {
							schemaVersion: 1,
							name: 'SeamBreakFactory',
							path: join(specDir, 'factory.json'),
							steps: [{ id: 'produce', kind: 'code' }, { id: 'consume', kind: 'code' }],
							flows: [{ name: 'default', steps: ['produce', 'consume'] }]
						},
						sampleInput: {},
						environmentGuard: { mode: 'mock', refusePaidCalls: true, ready: true, failurePolicy: 'stop' }
					},
					{
						'read-target-files': async () => ({ content: '{}' }),
						'run-target-factory': (_action, req) => runTargetFactoryAction(dir, join(dir, 'out'), req)
					}
				),
			'missing expectedKey'
		);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test('#1570: UIDesignFactory save-run-json accepts empty revised-artboards and passes originals through', async () => {
	const result = await executeSaveRunJson({
		'self-check-report': { status: 'clean', passed: true, clean: true, issues: [] },
		'rendered-artboards': [{ title: 'Home Desktop', checksum: 'abc123' }],
		'revised-artboards': [],
		'revised-html': '<!doctype html><html><body><main>Clean</main></body></html>'
	});
	const runJson = result['run-json'] as Record<string, unknown>;
	expect(runJson.status).toBe('saved');
	expect((runJson.counts as Record<string, number>)['revised-artboards']).toBe(0);
	expect(runJson['effective-artboards']).toEqual([{ title: 'Home Desktop', checksum: 'abc123' }]);
});

test('#1571: UIPlanFactory plan-sections catches plain prose output with E_CHECK_FAILED', async () => {
	await expectErrorMessage(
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

test('#1571: UIPlanFactory save-plan accepts post-#1549 aliased keys and writes plan files', async () => {
	const written: Array<{ path: string; content: string }> = [];
	const result = await executeSavePlan(
		{
			'validated target name': 'hub-home',
			'plan-sections output': [{ id: 's1', title: 'Header', content: 'Navigation bar.' }],
			'plan-shared output': [{ name: 'PageHeader', kind: 'component', description: 'Shared header' }],
			'change-fit classification per part': { PageHeader: 'keep' },
			'shared library index': [{ name: 'PageHeader', path: 'shared/PageHeader' }],
			'repo modules index': [{ name: 'PageHeader', path: 'src/PageHeader.tsx' }]
		},
		{
			'filesystem.write-plan': async (_action, req) => {
				written.push({ path: String(req.path), content: String(req.content) });
				return { ok: true, path: req.path };
			}
		}
	);
	expect(written).toHaveLength(2);
	expect(String(result['plan.md'])).toContain('Header');
});

test('#1572: testerRunAction executes real commands and sshDcnuc3Action validates request', async () => {
	const outDir = mkdtempSync(join(tmpdir(), 'harness-tester-real-'));
	try {
		const pass = await testerRunAction(ROOT, outDir, { command: 'echo ok' });
		expect(pass.passed).toBe(true);
		const fail = await testerRunAction(ROOT, outDir, { command: 'exit 1' });
		expect(fail.passed).toBe(false);
		expect(() => sshDcnuc3Action(ROOT, {})).toThrow('E_BAD_ACTION_REQUEST');
	} finally {
		rmSync(outDir, { recursive: true, force: true });
	}
});

test('#1572: PlanFactory load-and-capture captures real sibling HTML instead of synthetic HTML', async () => {
	const capturedHtml: string[] = [];
	const res = await executeLoadAndCapture(
		{
			'validated-inputs': { 'design-ref': 'designs/pages/hub-home/design.md', 'plan-name': 'hub-home', approved: true },
			'review-item': 'rev-1',
			'rework-feedback': ''
		},
		{
			'read-design': async (_action, req) => {
				const p = String(req.path);
				if (p.endsWith('design.md')) return { content: '# Hub Home\n## Artboards\n- Desktop\n## Library\n- Card' };
				if (p.endsWith('artboards.html')) return { content: '<!doctype html><html><body><main>REAL ARTBOARD</main></body></html>' };
				if (p.endsWith('library.html')) return { content: '<!doctype html><html><body><main>REAL LIBRARY</main></body></html>' };
				throw new Error('ENOENT');
			},
			'playwright-capture': async (_action, req) => {
				capturedHtml.push(String(req.html));
				return { png: 'ZmFrZQ==', format: 'png' };
			}
		}
	);
	expect(capturedHtml[0]).toContain('REAL ARTBOARD');
	expect(capturedHtml[1]).toContain('REAL LIBRARY');
	expect((res['artboard-captures'] as Array<Record<string, unknown>>)[0]?.captureSource).toBe('real');
});
