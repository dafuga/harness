// @harness-uid u_sbz3zzk4fx
import { runCommandFactoryTarget } from './runCommandFactoryTarget';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type {
	FactoryOutsideAdapter,
	FactoryRunModelCaller
} from '../../src/commands/development-tooling/factory-command/factoryRun.types';
import {
	pickFlow,
	readRunSpec
} from '../../src/commands/development-tooling/factory-command/factoryRunLoad';
import { liveModelCaller } from '../../src/commands/development-tooling/factory-command/factoryRunModel';
import { runFactory } from '../../src/commands/development-tooling/factory-command/factoryRunRunner';

import type {
	GateMode,
	TestFactoryGateEntry,
	TestFactoryGateOptions
} from './checkTestFactory.types';
import { validateTargetFactoryFile, verifyTestFactoryReceipt } from './checkTestFactory';

const testFactoryLocalActions = new Set(['read-target-files:read', 'run-target-factory:run']);

interface TestTarget {
	root: string;
	outDir: string;
	name: string;
	path: string;
	mock: boolean;
	budgetUsd: number;
	model: string;
	modelCaller: FactoryRunModelCaller;
	runner: NonNullable<TestFactoryGateOptions['runFactoryFn']>;
}

function readJson(path: string) {
	return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : undefined;
}

// The first flow can be a short circuit, such as keeping an already approved canvas.
function gateFlow(spec: ReturnType<typeof readRunSpec>) {
	const ai = new Set(spec.steps.filter((step) => step.kind === 'ai').map((step) => step.id));
	return spec.flows?.find((flow) => flow.steps.some((id) => ai.has(id)));
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// One flow shares one input bag, so samples for an input consumed by several
// steps must be unioned or later consumers lose the fields they require.
function mergeSampleValue(existing: unknown, incoming: unknown): unknown {
	if (Array.isArray(existing) && Array.isArray(incoming)) {
		const merged = [...existing];
		const seen = new Set(existing.map((entry) => JSON.stringify(entry)));
		for (const entry of incoming) {
			const key = JSON.stringify(entry);
			if (!seen.has(key)) {
				seen.add(key);
				merged.push(entry);
			}
		}
		return merged;
	}
	if (isRecord(existing) && isRecord(incoming)) {
		const merged = { ...existing };
		for (const [key, value] of Object.entries(incoming))
			merged[key] = key in merged ? mergeSampleValue(merged[key], value) : value;
		return merged;
	}
	return existing;
}

function targetSample(root: string, name: string) {
	const spec = readRunSpec(root, name);
	const available: Record<string, unknown> = {};
	const produced = new Set<string>();
	for (const id of (gateFlow(spec) ?? pickFlow(spec)).steps) {
		const step = spec.steps.find((entry) => entry.id === id);
		if (!step) continue;
		for (const [key, value] of Object.entries(stepSample(root, name, id))) {
			if (produced.has(key)) continue;
			available[key] = Object.hasOwn(available, key)
				? mergeSampleValue(available[key], value)
				: value;
		}
		for (const output of step.outputs ?? []) {
			produced.add(output);
			produced.add(output.split(': ')[0]!);
		}
	}
	return available;
}

function stepSample(root: string, name: string, step: string) {
	const dir = join(root, 'output/built-factories', name, 'steps', step);
	const rows = readJson(join(dir, 'judge-rows.json'));
	const samples = readJson(join(dir, 'samples.json'));
	const success = Array.isArray(rows)
		? new Set(rows.filter((row) => (row.scenario ?? 'success') === 'success').map((row) => row.id))
		: undefined;
	const id = Object.keys(samples ?? {}).find((key) => !success || success.has(key));
	const sample = id === undefined ? undefined : samples[id];
	const values = Object.fromEntries(
		Object.entries(sample ?? {}).filter(([key]) => !key.startsWith('$'))
	);
	// The capture fixture is a one-pixel PNG. Keep the matching source text for infer-data.
	if (name === 'PlanFactory' && step === 'load-and-capture') {
		const text = sample?.$actions?.['read-design:read']?.reply?.content;
		if (typeof text === 'string') values['design-description'] = text;
	}
	return values;
}

/** Share one budget across the tested factory and any diagnostic calls. */
function testFactorySpend(root: string, budgetUsd: number) {
	const call = liveModelCaller(root);
	let costUsd = 0;
	let paidCalls = 0;
	const caller: FactoryRunModelCaller = async (request) => {
		const maximum = Math.min(request.maxBudgetUsd, budgetUsd - costUsd);
		if (maximum <= 0) throw new Error('TestFactory exhausted the shared live budget.');
		const result = await call({ ...request, maxBudgetUsd: maximum });
		paidCalls++;
		costUsd += result.costUsd;
		if (costUsd > budgetUsd) throw new Error('TestFactory exceeded the shared live budget.');
		return result;
	};
	return { caller, usage: () => ({ costUsd, paidCalls }) };
}

function testInputs(target: TestTarget) {
	return {
		targetType: 'factory',
		targetPath: target.path,
		sampleInput: targetSample(target.root, target.name),
		mode: target.mock ? 'mock' : 'ai',
		budgetUsd: target.mock ? 0 : target.budgetUsd
	};
}

function missingCall(root: string, name: string, mock: boolean, calls: number) {
	if (mock || calls > 0) return;
	if (readRunSpec(root, name).steps.some((step) => step.kind === 'ai'))
		return 'E_NO_LIVE_CALL: ' + name;
}

async function runTarget(target: TestTarget, inputs: Record<string, unknown>) {
	if (target.name === 'FactoryPlanFactory' || target.name === 'FactoryBuildFactory')
		return runCommandFactoryTarget(target);
	const values = new Map<string, Record<string, unknown>>();
	// The self-check tests TestFactory by running it against a different real factory.
	const nested =
		target.name === 'TestFactory'
			? {
					...target,
					name: 'DesignFactory',
					path: 'designs/factories/DesignFactory/factory.json',
					outDir: join(target.outDir, 'target')
				}
			: undefined;
	const receipt = await target.runner(target.name, {
		root: target.root,
		outDir: join(target.outDir, 'target'),
		mock: target.mock,
		budgetUsd: target.mock ? undefined : target.budgetUsd,
		model: target.mock ? undefined : target.model,
		modelCaller: target.modelCaller,
		testActions: nested ? testFactoryLocalActions : new Set(),
		outsideAdapter: nested && testFactoryTarget(nested),
		flow: nested
			? target.mock
				? 'mock-test'
				: 'ai-test'
			: gateFlow(readRunSpec(target.root, target.name))?.name,
		inputs: nested ? testInputs(nested) : inputs,
		onStepOutput: (id, outputs) => values.set(id, outputs)
	});
	// A paid diagnostic by the outer TestFactory cannot prove the nested target ran.
	// In a self-check the nested target enforces its own calls. Diagnosis may be a no-op.
	if (!nested && receipt.status === 'passed') {
		const missing = missingCall(target.root, target.name, target.mock, receipt.paidCalls);
		if (missing) throw new Error(missing);
	}
	const stepResults = receipt.steps
		.filter((step) => step.status !== 'skipped')
		.map((step) => ({
			stepId: step.stepId,
			status: step.status,
			output: values.get(step.stepId),
			...(step.error && { error: step.error })
		}));
	return {
		ok: receipt.status === 'passed',
		stepResults,
		targetOutputs: stepResults.at(-1) ?? {},
		costUsd: receipt.costUsd,
		paidCalls: receipt.paidCalls
	};
}

function testFactoryTarget(target: TestTarget): FactoryOutsideAdapter {
	return async (family, action, request) => {
		if (family === 'read-target-files' && action === 'read' && request.path === target.path) {
			return { content: readFileSync(join(target.root, target.path), 'utf8') };
		}
		if (family === 'run-target-factory' && action === 'run' && request.name === target.name) {
			return runTarget(target, request.inputs as Record<string, unknown>);
		}
		throw new Error(`Unexpected TestFactory action: ${family}:${action}`);
	};
}

type GateCase = Pick<TestTarget, 'root' | 'outDir' | 'budgetUsd'> & {
	factory: string;
	mode: GateMode;
	maxModel: string;
};

export async function runOneGateCase(
	ctx: GateCase,
	runner: NonNullable<TestFactoryGateOptions['runFactoryFn']>
): Promise<TestFactoryGateEntry> {
	const { factory, mode } = ctx;
	const targetPath = `designs/factories/${ctx.factory}/factory.json`;
	const targetError = /^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(ctx.factory)
		? validateTargetFactoryFile(ctx.root, targetPath)
		: 'E_INVALID_FACTORY_NAME: expected a registered factory name.';
	const failed = { factory, mode, passed: false };
	if (targetError) return { ...failed, costUsd: 0, paidCalls: 0, error: targetError };
	const spend = testFactorySpend(ctx.root, ctx.budgetUsd);
	try {
		const receipt = await runner('TestFactory', outerRunOptions(ctx, targetPath, spend.caller, runner));
		const usage = spend.usage();
		usage.costUsd = Math.max(usage.costUsd, receipt.costUsd);
		usage.paidCalls = Math.max(usage.paidCalls, receipt.paidCalls);
		const error =
			verifyTestFactoryReceipt({ ...receipt, ...usage }, ctx.mode, ctx.budgetUsd) ??
			missingCall(ctx.root, ctx.factory, ctx.mode === 'mock', usage.paidCalls);
		const { stoppedAt } = receipt;
		return { factory, mode, passed: !error, ...usage, stoppedAt, error };
	} catch (caught) {
		return {
			...failed,
			...spend.usage(),
			error: caught instanceof Error ? caught.message : String(caught)
		};
	}
}

function outerRunOptions(
	ctx: GateCase,
	path: string,
	modelCaller: FactoryRunModelCaller,
	runner: NonNullable<TestFactoryGateOptions['runFactoryFn']>
) {
	const mock = ctx.mode === 'mock';
	const outDir = join(ctx.outDir, ctx.factory, ctx.mode);
	const { root, factory: name, maxModel: model, budgetUsd } = ctx;
	const target = { root, outDir, name, path, mock, model, budgetUsd, modelCaller, runner };
	return {
		root: ctx.root,
		outDir,
		mock,
		flow: mock ? 'mock-test' : 'ai-test',
		budgetUsd: mock ? undefined : ctx.budgetUsd,
		model: mock ? undefined : ctx.maxModel,
		modelCaller,
		testActions: testFactoryLocalActions,
		outsideAdapter: testFactoryTarget(target),
		inputs: testInputs(target)
	};
}
