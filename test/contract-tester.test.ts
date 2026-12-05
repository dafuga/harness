import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { runContractTester } from '../scripts/contract-tester';
import { bindCases } from '../scripts/contract-tester/bindCases';
import { assertCall } from '../scripts/contract-tester/callable';
import { suiteSchema } from '../scripts/contract-tester/caseSchema';
import type { NodeCase } from '../scripts/contract-tester/caseSchema.types';
import { contractRows } from '../scripts/contract-tester/coverageRules';
import { fakeDependencies } from '../scripts/contract-tester/fakeDependencies';
import { detectLaneFault } from '../scripts/contract-tester/laneFaults';
import { isTypeOnlyModule, proveTypeOnlyRow } from '../scripts/contract-tester/typeCompileProof';
import pilot from '../specification/loops/generic-contract-tester/pilot.json';
import { readContractCatalog } from '../src/commands/development-tooling/contracts-command/readContractCatalog';
import { runContextCheck } from './contract-tester-type-rows.cases';

const root = fileURLToPath(new URL('../', import.meta.url));
const call = {
	id: 'case',
	kind: 'call',
	target: { source: 'src/helpers/strings/case.ts', export: 'toKebabCase' },
	input: { args: [{ value: 'Hello world' }] },
	expect: { value: 'hello-world' }
};

function suite(test: unknown) {
	return { schemaVersion: 1, modules: [{ unit: 'function.case', cases: [test] }] };
}

test('rejects unknown keys, ambiguous input and a partial or mixed outcome', () => {
	expect(suiteSchema.safeParse(suite(call)).success).toBe(true);
	const invalid = [
		{ ...call, command: 'ignored?' },
		{ ...call, input: { args: [], fixture: 'example' } },
		{ ...call, expect: { throws: { class: 'TypeError' } } },
		{ ...call, expect: { value: 1, throws: { class: 'TypeError', message: 'one' } } }
	];
	for (const test of invalid) expect(suiteSchema.safeParse(suite(test)).success).toBe(false);
});

test('binds only declared target exports and referenced fixture data', async () => {
	const source = {
		...suite({ ...call, input: { fixture: 'words' } }),
		fixtures: { words: call.input }
	};
	const rows = await bindCases(root, suiteSchema.parse(source));
	expect(rows[0].cases[0]).toMatchObject({ args: call.input.args });
	const outside = suiteSchema.parse(
		suite({ ...call, target: { ...call.target, source: '../case.ts' } })
	);
	await expect(bindCases(root, outside)).rejects.toThrow('Source is outside the unit');
	const privateExport = suiteSchema.parse(
		suite({ ...call, target: { ...call.target, export: 'privateHelper' } })
	);
	await expect(bindCases(root, privateExport)).rejects.toThrow('not a declared operation');
});

test('requires exact structural output and the exact error class and message', async () => {
	const expected = { throws: { class: 'TypeError', message: 'expected' } };
	await expect(
		assertCall(() => Promise.reject(new TypeError('expected')), expected)
	).resolves.toBeUndefined();
	await expect(assertCall(() => Promise.reject(new Error('expected')), expected)).rejects.toThrow(
		'differs'
	);
	await expect(
		assertCall(() => Promise.reject(new TypeError('expected.')), expected)
	).rejects.toThrow('differs');
	await expect(
		assertCall(() => ({ value: 'exact', extra: undefined }), { value: { value: 'exact' } })
	).rejects.toThrow('differs');
	await expect(assertCall(() => undefined, { value: null })).rejects.toThrow('differs');
});

test('allows only declared provider operations and detects extra or missing interactions', async () => {
	const module = suiteSchema
		.parse(pilot)
		.modules.find(({ unit }) => unit === 'command.agents-providers-module-task')!;
	const [valid] = await bindCases(root, { schemaVersion: 1, fixtures: {}, modules: [module] });
	const test = valid.cases.find(({ id }) => id === 'list-uses-service') as NodeCase;
	const fakes = fakeDependencies(test);
	const [service] = fakes.args(test.construct ?? []) as [
		{ list: (...args: unknown[]) => Promise<unknown> }
	];
	expect(() => fakes.check()).toThrow('unused');
	await expect(service.list()).resolves.toEqual([]);
	expect(() => fakes.check()).not.toThrow();
	await expect(service.list()).rejects.toThrow('Unexpected dependency interaction');
	expect(() => fakes.check()).toThrow('Unexpected dependency interaction');
	const used = module.cases[0];
	if (used.kind !== 'cli') throw new Error('Expected the pilot CLI case.');
	used.fakes[0].operation = 'ModuleTaskService.nonexistent';
	await expect(
		bindCases(root, { schemaVersion: 1, fixtures: {}, modules: [module] })
	).rejects.toThrow('does not provide');
});

test('coverage counts scoped scenario states and exposes unrepresentable effects', async () => {
	const entries = await readContractCatalog(root);
	const catalog = new Map(entries.map((entry) => [entry.id, entry]));
	const component = catalog.get('reports.component.activity-list')!;
	const adapter = catalog.get('adapter.evidence-tree')!;
	const visual = contractRows(component, catalog, new Map());
	const calls = contractRows(adapter, catalog, new Map());
	expect(visual.map((row) => row.case)).toContain('activity-list-states/expanded');
	expect(calls).toContainEqual({
		case: 'EvidenceTreeAdapter.readMany',
		gap: 'non-JSON runtime return'
	});
});

test('the runner and standalone command require the opt-in flag before reading case data', async () => {
	await expect(runContractTester(['does-not-exist.json'])).rejects.toThrow('--experimental');
	const result = spawnSync('bun', ['scripts/contract-tester.ts', 'does-not-exist.json'], {
		cwd: root,
		encoding: 'utf8'
	});
	expect(result.status).toBe(2);
	expect(result.stderr).toContain('--experimental');
});

test('shadow router proves type-only modules against named subject type and refuses wrong types', async () => {
	const runCtx = resolve(
		root,
		'packages/desktop/src/models/development-tooling/RunContext.types.ts'
	);
	expect(isTypeOnlyModule([runCtx])).toBe(true);
	const created = { category: 'page', entityId: 'e1', threadId: null, requestSaved: false };
	const ok = await proveTypeOnlyRow(
		'desktop.model.run-context-types',
		{
			caseId: 'phase-word',
			kind: 'state',
			subject: 'RunEvent',
			arrange: "event = {runId:'r1',kind:'status',phase:'saving',detail:'d'}",
			call: 'read status event phase',
			assert: "event.phase is 'saving'",
			evidence: { lane: 'node', values: ['saving'] },
			typeCheck: runContextCheck()
		},
		runCtx
	);
	expect(ok.verdict).toBe('proven');
	const bad = await proveTypeOnlyRow(
		'desktop.model.run-context-types',
		{
			caseId: 'created-null-thread',
			kind: 'state',
			subject: 'CreatedEntity',
			arrange: "created = {category:'page',entityId:'e1',threadId:null,requestSaved:false}",
			call: 'read created.threadId',
			assert: 'created.threadId is null',
			evidence: { lane: 'node', values: [null] },
			typeCheck: runContextCheck('CreatedEntity', created, [{ path: 'threadId', equals: null }])
		},
		runCtx
	);
	expect(bad.verdict).toBe('refused');
	expect(bad.stage).toBe('assertion');

	const fault = detectLaneFault('reports.component.select', {
		caseId: 'default-value',
		kind: 'default',
		arrange: "label 'Sort'",
		call: 'select option',
		assert: "value is 'b'",
		evidence: { lane: 'node', values: ['b'] },
		browser: {
			pkgDir: 'packages/reports',
			componentFile: 'packages/reports/src/components/shared-primitives/Select.svelte',
			actions: [{ kind: 'selectOption', target: { role: 'combobox', name: 'Sort' }, value: 'b' }],
			checks: [{ kind: 'bound', name: 'value', equals: 'b' }]
		}
	});
	expect(fault?.verdict).toBe('contract-defect');
	expect(fault?.stage).toBe('action');
});
