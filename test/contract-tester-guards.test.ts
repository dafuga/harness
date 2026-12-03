import { spawnSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { createBrowserRowHost } from '../scripts/contract-tester/browserRowHost';
import { verifyLockedEvidence } from '../scripts/contract-tester/lockedEvidence';
import { checkPlainNodeRenderRow, type SsrHost } from '../scripts/contract-tester/nodeRenderCheck';
import { proveTypeOnlyRow } from '../scripts/contract-tester/typeCompileProof';
import { createTempDirectorySync } from './support/temporary';

const root = fileURLToPath(new URL('../', import.meta.url));

test('locked evidence requires exact list equality and exact error class + message', () => {
	expect(verifyLockedEvidence(['a', 'b'], undefined, { values: ['a', 'b'] }).ok).toBe(true);
	expect(verifyLockedEvidence(['a', 'b', 'extra'], undefined, { values: ['a', 'b'] }).ok).toBe(
		false
	);
	expect(verifyLockedEvidence(['b', 'a'], undefined, { values: ['a', 'b'] }).ok).toBe(false);
	expect(verifyLockedEvidence(['a'], undefined, { values: [] }).ok).toBe(false);
	expect(verifyLockedEvidence(['a'], undefined, {}).ok).toBe(false);
	expect(verifyLockedEvidence(['a'], undefined, undefined).ok).toBe(false);

	const boom = new TypeError('bad input');
	expect(verifyLockedEvidence([], boom, { throws: true }).ok).toBe(false);
	expect(verifyLockedEvidence([], boom, { throws: 'TypeError' }).ok).toBe(false);
	expect(verifyLockedEvidence([], boom, { throws: 'bad input' }).ok).toBe(false);
	expect(verifyLockedEvidence([], boom, { throws: { name: 'TypeError' } }).ok).toBe(false);
	expect(verifyLockedEvidence([], boom, { throws: 'RangeError: bad input' }).ok).toBe(false);
	expect(verifyLockedEvidence([], boom, { throws: 'TypeError: wrong message' }).ok).toBe(false);
	expect(verifyLockedEvidence([], boom, { throws: 'TypeError: bad input' }).ok).toBe(true);
	expect(
		verifyLockedEvidence([], boom, { throws: { name: 'TypeError', message: 'bad input' } }).ok
	).toBe(true);
});

test('type lane refuses wrong module exporting another matching type or vacuous type', async () => {
	const dir = createTempDirectorySync('efbk7s-type-guard-');
	try {
		mkdirSync(join(dir, 'specification/units'), { recursive: true });
		const wrongNameFile = join(dir, 'Wrong.types.ts');
		writeFileSync(
			wrongNameFile,
			'export interface OtherEvent { runId: string; phase: "saving"; }\n'
		);
		const row = {
			caseId: 'phase-word',
			kind: 'state',
			subject: 'RunEvent',
			arrange: "event = { runId: 'r1', phase: 'saving' }",
			call: 'Object.keys(await import("./Wrong.types"))',
			assert: "event.phase is 'saving'",
			evidence: { lane: 'node' as const, values: ['saving'] },
			typeCheck: {
				file: 'Wrong.types.ts',
				type: 'RunEvent',
				value: { runId: 'r1', phase: 'saving' },
				compiles: true,
				read: [{ path: 'phase', equals: 'saving' }]
			}
		};
		const wrongName = await proveTypeOnlyRow('test.wrong-name', row, wrongNameFile);
		expect(wrongName.verdict).toBe('refused');
		expect(wrongName.stage).toBe('bind/setup');

		const vacuousFile = join(dir, 'Vacuous.types.ts');
		writeFileSync(vacuousFile, 'export type RunEvent = Record<string, unknown>;\n');
		const vacuousRow = { ...row, typeCheck: { ...row.typeCheck, file: 'Vacuous.types.ts' } };
		const vacuous = await proveTypeOnlyRow('test.vacuous', vacuousRow, vacuousFile);
		expect(vacuous.verdict).toBe('refused');
		expect(vacuous.stage).toBe('assertion');
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test('node worker timeout produces timeout status rather than invalid', () => {
	const slowDir = createTempDirectorySync('efbk7s-timeout-');
	try {
		const slowMod = join(slowDir, 'slow.ts');
		writeFileSync(slowMod, 'export async function hang() { await new Promise(() => {}); }\n');
		const script = `
			import { runSuite } from './scripts/contract-tester/runSuite';
			const out = await runSuite(process.cwd(), [{
				unit: 'test.slow',
				cases: [{ id: 'hang', kind: 'call', target: { source: ${JSON.stringify(slowMod)}, export: 'hang' }, args: [], fakes: [], providers: [], expect: { value: null } }]
			}], ${JSON.stringify(join(root, 'scripts/contract-tester.ts'))}, { workers: 1, repeat: 1, nodeOnly: true, nodeTimeoutMs: 150 });
			console.log(JSON.stringify(out[0].cases[0]));
		`;
		const res = spawnSync('bun', ['-e', script], { cwd: root, encoding: 'utf8' });
		expect(res.status).toBe(0);
		expect(JSON.parse(res.stdout).status).toBe('timeout');
	} finally {
		rmSync(slowDir, { recursive: true, force: true });
	}
});

test('SSR and browser shadow lanes return timeout verdict on timeout', async () => {
	const select = 'packages/reports/src/components/shared-primitives/Select.svelte';
	const hangingSsr: SsrHost = {
		root: resolve(root),
		owned: () => [join(root, select)],
		load: async () => ({ kind: 'ok', body: '', head: '' }),
		render: () => new Promise(() => {}),
		close: async () => {}
	};
	const ssrRes = await checkPlainNodeRenderRow(
		'reports.component.select',
		{
			caseId: 'ssr-timeout',
			kind: 'state',
			arrange: '',
			call: '',
			assert: '',
			evidence: { lane: 'node', values: ['x'] },
			ssr: {
				pkgDir: 'packages/reports',
				componentFile: select,
				checks: [{ kind: 'text', selector: 'label', equals: 'x' }]
			}
		},
		hangingSsr,
		50
	);
	expect(ssrRes?.verdict).toBe('timeout');

	// A missing action target is now refused (TargetMissingError); a 1 ms mount deadline is a timeout.
	const host = createBrowserRowHost(root, undefined, 250, { mountTimeoutMs: 1 });
	try {
		const browserRes = await host.runRow(
			'reports.component.select',
			'browser-timeout',
			{
				pkgDir: 'packages/reports',
				componentFile: 'packages/reports/src/components/shared-primitives/Select.svelte',
				props: { label: 'Sort', value: '' },
				snippets: { children: '<option value="">None</option>' },
				actions: [{ kind: 'click', target: { role: 'button', name: 'DoesNotExist' } }],
				checks: [{ kind: 'count', target: { selector: 'select' }, equals: 1 }]
			},
			{ lane: 'browser', values: [1] }
		);
		expect(browserRes.verdict).toBe('timeout');
	} finally {
		await host.close();
	}
}, 20_000);
