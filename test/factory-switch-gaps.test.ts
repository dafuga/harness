import { expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { executeLoadAndCapture } from '../output/built-factories/PlanFactory/steps/load-and-capture/load-and-capture';
import { executeRunTargetSteps } from '../output/built-factories/TestFactory/steps/run-target-steps/run-target-steps';
import { executeSaveRunJson } from '../output/built-factories/UIDesignFactory/steps/save-run-json/save-run-json';
import { executeSavePlan } from '../output/built-factories/UIPlanFactory/steps/save-plan/save-plan';
import {
	runTargetFactoryAction,
	sshDcnuc3Action,
	testerRunAction
} from '../src/commands/development-tooling/factory-command/factoryRunHostTools';

const ROOT = process.cwd();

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
	expect(calls[0]?.action).toBe('run');
	expect(calls[0]?.request.name).toBe('DesignFactory');
	expect(calls[0]?.request.mock).toBe(true);
	expect(result.stepResults).toEqual([
		{ id: 'validate-inputs', status: 'passed', outputs: ['validated'] }
	]);
	expect((result.targetOutputs as Record<string, unknown>).factory).toBe('DesignFactory');
});

test('#1564: runTargetFactoryAction executes real built DesignFactory steps via runFactory', async () => {
	const outDir = mkdtempSync(join(tmpdir(), 'harness-testfactory-real-'));
	try {
		const res = await runTargetFactoryAction(ROOT, outDir, {
			name: 'DesignFactory',
			mock: true,
			inputs: {
				name: 'demo-factory',
				goal: [
					'Name: demo-factory',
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

test('#1570: UIDesignFactory save-run-json accepts empty revised-artboards when 0 redraws', async () => {
	const result = await executeSaveRunJson({
		'self-check-report': { status: 'clean', passed: true, clean: true, issues: [] },
		'rendered-artboards': [{ title: 'Home Desktop', checksum: 'abc123' }],
		'revised-artboards': [],
		'revised-html': '<!doctype html><html><body><main>Clean</main></body></html>'
	});
	const runJson = result['run-json'] as Record<string, unknown>;
	expect(runJson.status).toBe('saved');
	const counts = runJson.counts as Record<string, number>;
	expect(counts['rendered-artboards']).toBe(1);
	expect(counts['revised-artboards']).toBe(0);
});

test('#1571: UIPlanFactory save-plan accepts prose from plan-sections and post-#1549 keys', async () => {
	const written: Array<{ path: string; content: string }> = [];
	const result = await executeSavePlan(
		{
			'validated target name': 'hub-home',
			'plan-sections output':
				'1. Header: Navigation bar and search.\n2. Needs You: Action cards requiring attention.',
			'plan-shared output': '- PageHeader: Shared page header\n- ActionCard: Shared card shell',
			'change-fit classification per part': 'PageHeader: keep\nActionCard: adapt',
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
	expect(String(result['plan.md'])).toContain('Needs You');
	expect(String(result['plan.txt'])).toContain('PageHeader');
});

test('#1572: testerRunAction executes real commands and sshDcnuc3Action validates request', async () => {
	const outDir = mkdtempSync(join(tmpdir(), 'harness-tester-real-'));
	try {
		const pass = await testerRunAction(ROOT, outDir, { command: 'echo ok' });
		expect(pass.ok).toBe(true);
		expect(pass.passed).toBe(true);
		expect(pass.stdout).toBe('ok');

		const fail = await testerRunAction(ROOT, outDir, { command: 'exit 1' });
		expect(fail.ok).toBe(true);
		expect(fail.passed).toBe(false);
		expect(fail.exitCode).toBe(1);

		expect(() => sshDcnuc3Action(ROOT, {})).toThrow('E_BAD_ACTION_REQUEST');
	} finally {
		rmSync(outDir, { recursive: true, force: true });
	}
});

test('#1572: PlanFactory load-and-capture captures real sibling HTML instead of synthetic HTML', async () => {
	const capturedHtml: string[] = [];
	const res = await executeLoadAndCapture(
		{
			'validated-inputs': {
				'design-ref': 'designs/pages/hub-home/design.md',
				'plan-name': 'hub-home',
				approved: true
			},
			'review-item': 'rev-1',
			'rework-feedback': ''
		},
		{
			'read-design': async (_action, req) => {
				const path = String(req.path);
				if (path.endsWith('design.md')) {
					return { content: '# Hub Home\n## Artboards\n- Desktop\n## Library\n- Card' };
				}
				if (path.endsWith('artboards.html')) {
					return { content: '<!doctype html><html><body><main>REAL ARTBOARD</main></body></html>' };
				}
				if (path.endsWith('library.html')) {
					return { content: '<!doctype html><html><body><main>REAL LIBRARY</main></body></html>' };
				}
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
	const artboards = res['artboard-captures'] as Array<Record<string, unknown>>;
	const library = res['library-captures'] as Array<Record<string, unknown>>;
	expect(artboards[0]?.captureSource).toBe('real');
	expect(library[0]?.captureSource).toBe('real');
});
