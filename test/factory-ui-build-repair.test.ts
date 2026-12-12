import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, vi } from 'vitest';
import { runFactory } from '../src/commands/development-tooling/factory-command/factoryRunRunner';
import type { FactoryRunModelRequest } from '../src/commands/development-tooling/factory-command/factoryRun.types';
import { runModuleUnitTestFactory } from '../src/commands/development-tooling/factory-command/moduleUnitTestFactory';
import { buildRepair } from '../src/commands/development-tooling/factory-command/uiBuildRepair';
import { publicFields } from '../src/commands/development-tooling/factory-command/uiBuildEye';
import {
	assertUiNavigation,
	navigationCandidateReason
} from '../src/commands/development-tooling/factory-command/uiBuildNavigation';

const path = 'src/Stock.svelte';
const file = { path, content: '<section data-part="stock">Ready</section>' };
const planSha256 = 'a'.repeat(64);
const row = {
	part: 'stock',
	path,
	target: path,
	componentName: 'Stock',
	planSha256,
	content: 'Stock',
	sharedDependencies: []
};
const png =
	'iVBORw0KGgoAAAANSUhEUgAAAAQAAAADCAYAAAC09K7GAAAAJElEQVR4AQ3BsQ0AIBAAoSOxsrZ2/y31wT73IYTWCCG0RgihD0AnAXgSXrb1AAAAAElFTkSuQmCC';
const trusted = {
	'wave-work': { order: ['stock'] },
	'prepared-targets': [row],
	'judge-rows': [{ ...row, status: 'pending-review' }],
	'target APIs': [],
	'approved design': {
		name: 'Stock',
		item: 'sample',
		planCommit: 'b'.repeat(40),
		planSha256,
		png,
		instructions: ['Retain the shell.'],
		sheetSha256: createHash('sha256').update(Buffer.from(png, 'base64')).digest('hex')
	}
};
const code = 'code-part';
const modules = 'run-module-unit-tests';
const review = 'test-part-and-eye-review';
const flow = 'build-approved-ui-page';
const steps = [
	{ id: code, kind: 'ai', outputs: ['ui-part-code'], retries: { maxAttempts: 3 } },
	{ id: modules, kind: 'code', outsideActions: ['module-tests:invoke'] },
	{ id: review, kind: 'code', outsideActions: ['part-tester:run'] },
	{ id: 'land-wave', kind: 'code', outsideActions: ['git:push-branch'] }
];
const bodies = [
	`if(input['ui-part-code']||input['module-test-result']||input.subFactoryResult)throw Error('Stale runner evidence');
 return deps.model({prompt:'Generate stock',facts:{}});`,
	`const tests=await deps['module-tests']('invoke',{part:input['ui-part-code']});
 return {'module-test-result':tests,subFactoryResult:tests};`,
	`return deps['part-tester']('run',{});`,
	`return deps.git('push-branch',{});`
];

function fixture(root: string) {
	const name = 'UIBuildFactory';
	const planPath = 'factory.json';
	const flows = [{ name: flow, steps: steps.map((s) => s.id) }];
	writeFileSync(join(root, planPath), JSON.stringify({ name, steps, flows }));
	steps.forEach(({ id }, index) => {
		const fn = id
			.split('-')
			.map((s) => s.charAt(0).toUpperCase() + s.slice(1))
			.join('');
		mkdirSync(join(root, id));
		writeFileSync(
			join(root, id, id + '.ts'),
			'export async function execute' + fn + '(input,deps){' + bodies[index] + '}'
		);
	});
	return { root, planPath, stepsDir: root, outDir: 'out', flow, inputs: {} };
}

async function exercise(failure: string) {
	const root = mkdtempSync(join(tmpdir(), 'candidate-ledger-'));
	const evidence: Record<string, unknown> = {};
	const control = buildRepair(evidence);
	const publish = vi.fn(() => {
		if (failure === 'publish') throw Error('publish refused');
		return {};
	});
	const modelCaller = vi.fn(async (req: FactoryRunModelRequest) => {
		if (failure === 'model') throw Error('model unavailable');
		const first = modelCaller.mock.calls.length === 1;
		const content = first ? '<p>Missing marker</p>' : file.content;
		return { model: req.model, costUsd: 0.2, data: { files: [{ path, content }] } };
	});
	const outsideAdapter = control.bind(async (family) => {
		if (family === 'git') return publish();
		if (family === 'part-tester') {
			control.beforeRender();
			expect(evidence['ui-part-code']).toBe(JSON.stringify({ files: [file] }));
			return { 'part-review-result': { passed: true } };
		}
		if (failure === 'spoof')
			throw Object.assign(Error('MODULE_UNIT_TESTS_FAILED: MISSING_MARKER'), {
				code: 'MODULE_UNIT_TESTS_FAILED',
				reason: 'MISSING_MARKER'
			});
		return runModuleUnitTestFactory(
			{ factory: 'ModuleUnitTestFactory', inputs: { ...trusted, ...evidence } },
			['mock']
		);
	});
	try {
		const result = await runFactory('UIBuildFactory', {
			...fixture(root),
			modelCaller,
			outsideAdapter,
			budgetUsd: failure === 'budget' ? 0.4 : 1,
			onStepOutput: (_, outputs) => control.retain(outputs),
			uiCodeFacts: () => {
				expect(evidence).toEqual({});
				return { ...trusted, ...control.codeFacts() };
			}
		});
		const saved = JSON.parse(readFileSync(result.receiptPath, 'utf8'));
		expect(saved).toEqual(JSON.parse(JSON.stringify(result)));
		return { saved, modelCaller, publish };
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
}

test('reuses the ledger and retains rejection without stale evidence', async () => {
	const { saved, modelCaller, publish } = await exercise('success');
	expect(saved).toMatchObject({ status: 'passed', paidCalls: 2, modelCalls: 2, costUsd: 0.4 });
	expect(saved).not.toHaveProperty('stoppedAt');
	expect(saved.steps[1]).toMatchObject({
		status: 'failed',
		repaired: true,
		repairFeedback: { stage: 'module', reason: 'MISSING_MARKER' }
	});
	expect(modelCaller).toHaveBeenCalledTimes(2);
	expect(publish).toHaveBeenCalledOnce();
});
test('a later publish failure wins over the recovered refusal', async () => {
	const { saved, modelCaller, publish } = await exercise('publish');
	expect(saved).toMatchObject({ status: 'failed', stoppedAt: 'land-wave' });
	expect(saved.steps[1].repaired).toBe(true);
	expect(modelCaller).toHaveBeenCalledTimes(2);
	expect(publish).toHaveBeenCalledOnce();
});
test.each([
	['model', code],
	['spoof', modules],
	['budget', code]
])('terminal %s failure uses one caller invocation', async (failure, stoppedAt) => {
	const { saved, modelCaller, publish } = await exercise(failure);
	expect(saved).toMatchObject({ status: 'failed', stoppedAt });
	expect(modelCaller).toHaveBeenCalledOnce();
	expect(publish).not.toHaveBeenCalled();
	if (failure === 'budget') {
		expect(saved.modelCalls).toBe(1);
		expect(saved.steps[2].modelCalls).toBe(0);
		expect(saved.steps[2]).toMatchObject({ candidateAttempt: 2, errorCode: 'E_BUDGET_CAP' });
		expect(saved.steps[1]).not.toHaveProperty('repaired');
	}
});
test('request keys and copied diagnostics cannot grant a retry', () => {
	expect(
		publicFields({
			'candidate feedback': 1,
			'navigation feedback': 1,
			repairFeedback: 1,
			candidateAttempt: 2,
			repaired: true
		})
	).toEqual({});
	expect(
		navigationCandidateReason(Error('Unapproved component navigation (dynamic link value).'))
	).toBeUndefined();
});
test.each([
	['<a href={link}>Open</a>', 'dynamic link value'],
	['<a href="/bad">Open</a>', 'unknown destination'],
	['<a href="/ok">Wrong</a>', 'link label mismatch'],
	['<script>const item={href:"/bad"};</script>', 'unknown stored destination'],
	['<button formaction="/bad">Go</button>', 'unverified action'],
	['<button onclick={handler}>Open</button>', 'unverified callback']
])('requires a verified path for %s', (content, reason) => {
	const links = [{ href: '/ok', label: 'Open' }];
	const nav = [{ path, links, callbacks: [], shellControls: [] }];
	const source = JSON.stringify({ files: [{ path, content }] });
	function check(rows: unknown) {
		try {
			assertUiNavigation(rows, source);
		} catch (error) {
			return navigationCandidateReason(error);
		}
		throw Error('Expected navigation guard rejection');
	}
	expect(check(nav)).toEqual({ stage: 'navigation', path, reason });
	expect(check([])).toBeUndefined();
});
