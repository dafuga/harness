import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import {
	createSubFactoryCaller,
	finishFactoryCalls
} from '../src/commands/development-tooling/factory-command/factoryRunCallFactory';
import { hostActions } from '../src/commands/development-tooling/factory-command/FactoryBuildFactory.hostActions';
import { findMissingAdapters } from '../src/commands/development-tooling/factory-command/factoryRunAdapterRegistry';
import { runFactory } from '../src/commands/development-tooling/factory-command/factoryRunRunner';
import { stepFactoryCalls } from '../src/commands/development-tooling/factory-command/factoryRunStepCalls';

let outDir = '';
beforeEach(() => (outDir = mkdtempSync(join(tmpdir(), 'reference-steps-'))));
afterEach(() => rmSync(outDir, { recursive: true, force: true }));

const steps = [
	['UIPlanFactory', 'check-factory-references'],
	['UIBuildFactory', 'check-factory-references-start'],
	['UIBuildFactory', 'check-factory-references-before-land']
];

/** The step's own file only marks the point. The runner makes the check that can stop the run. */
async function finish(factory: string, id: string, own: string) {
	const root = process.cwd();
	const spec = JSON.parse(readFileSync(`designs/factories/${factory}/factory.json`, 'utf8'));
	const step = spec.steps.find((entry: { id: string }) => entry.id === id);
	const tally = { costUsd: 0, paidCalls: 0, modelCalls: 0, tokenUsage: [] };
	const args = [
		{ spec, root, outDir, mock: false },
		{ bag: {}, tally, outsideAdapter: async () => ({}) },
		{},
		runFactory
	] as unknown as Parameters<typeof createSubFactoryCaller>;
	const calls = stepFactoryCalls(args, createSubFactoryCaller(...args));
	const pages = { sample: { name: 'Sample', own: { c: [], a: [own], s: [] } } };
	const sources = {
		hubContracts: {
			source: 'hubContracts.json',
			content: JSON.stringify({ pages, contracts: {} })
		},
		prototypeFiles: [],
		designSheets: []
	};
	const result = { receipt: { status: 'passed' }, outputs: {} } as unknown as Parameters<
		typeof finishFactoryCalls
	>[3];
	await finishFactoryCalls(calls, step, { name: 'SamplePage', 'design-sources': sources }, result);
	return result;
}

test.each(steps)('%s %s runs the real reference check and stops on a finding', async (f, id) => {
	const { receipt, outputs } = await finish(f, id, 'NoSuchFactory');
	expect(receipt).toMatchObject({ status: 'failed', errorCode: 'FACTORY_REFERENCE_CHECK_FAILED' });
	expect(receipt.error).toContain('NoSuchFactory');
	expect(outputs).toEqual({});
});

test('a build needs no live handler for a check the runner makes, only for that one', () => {
	const action = 'factory-reference-check:invoke';
	const callFactory = { factory: 'FactoryReferenceCheckFactory' };
	const gap = (step: Parameters<typeof hostActions>[0][number]) =>
		findMissingAdapters('harness', hostActions([step]));
	expect(gap({ id: 'check', outsideActions: [action], callFactory })).toBeUndefined();
	expect(gap({ id: 'check', outsideActions: [action] })?.missing).toEqual([action]);
	const other = { id: 'check', outsideActions: [action, 'nobody:does-this'], callFactory };
	expect(gap(other)?.missing).toEqual(['nobody:does-this']);
});
