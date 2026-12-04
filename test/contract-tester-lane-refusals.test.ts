import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, expect, test } from 'vitest';
import type { LockedRow } from '../scripts/contract-tester/shadowTypes';
import { proveTypeOnlyRow } from '../scripts/contract-tester/typeCompileProof';
import { createTempDirectorySync } from './support/temporary';

// Type lane refusals: each fixture module is wrong in exactly one way and must not be proven.
const repo = createTempDirectorySync('lane-refusals-type-');
mkdirSync(join(repo, 'specification/units'), { recursive: true });
afterAll(() => rmSync(repo, { recursive: true, force: true }));

let counter = 0;
function unit(files: Record<string, string>): string[] {
	const dir = `u${counter++}`;
	mkdirSync(join(repo, dir), { recursive: true });
	return Object.entries(files).map(([name, text]) => {
		writeFileSync(join(repo, dir, name), text);
		return join(repo, dir, name);
	});
}

const rel = (abs: string) => abs.slice(repo.length + 1);
const GOOD = 'export interface Ev { id: string; done: boolean }\n';

function row(file: string, typeCheck: Record<string, unknown>, values?: unknown[]): LockedRow {
	return {
		caseId: 'c',
		kind: 'state',
		arrange: 'free text is never read',
		call: 'const e: Ev = { totally: "ignored" }',
		assert: 'ignored',
		evidence: { lane: 'node', values: values ?? [false], throws: null },
		typeCheck: { file: rel(file), type: 'Ev', ...typeCheck }
	};
}

const readDone = {
	value: { id: 'a', done: false },
	compiles: true,
	read: [{ path: 'done', equals: false }]
};

async function verdict(files: Record<string, string>, check = readDone, values?: unknown[]) {
	const sources = unit(files);
	return (await proveTypeOnlyRow('t.unit', row(sources[0], check, values), sources)).verdict;
}

test('type lane proves a correct type and refuses any/unknown types or fields', async () => {
	expect(await verdict({ 'A.types.ts': GOOD })).toBe('proven');
	expect(await verdict({ 'A.types.ts': 'export type Ev = any;\n' })).toBe('refused');
	expect(await verdict({ 'A.types.ts': 'export type Ev = unknown;\n' })).toBe('refused');
	const anyField = 'export interface Ev { id: string; done: any }\n';
	expect(await verdict({ 'A.types.ts': anyField })).toBe('refused');
}, 30_000);

test('type lane refuses a unit whose own source does not compile (unresolved type becomes any)', async () => {
	const broken = 'export interface Ev { id: string; done: MissingType }\n';
	expect(await verdict({ 'A.types.ts': broken })).toBe('refused');
}, 30_000);

test('type lane refuses a compiles:true row when the type lacks a field of the value', async () => {
	expect(await verdict({ 'A.types.ts': 'export interface Ev { id: string }\n' })).toBe('refused');
}, 30_000);

test('type lane refuses a compiles:false row when the type accepts the value', async () => {
	const reject = { value: { id: 'a', done: 'yes' }, compiles: false };
	expect(await verdict({ 'A.types.ts': GOOD }, reject as never)).toBe('proven');
	const wide = 'export interface Ev { id: string; done: boolean | string }\n';
	expect(await verdict({ 'A.types.ts': wide }, reject as never)).toBe('refused');
}, 30_000);

test('type lane uses locked values: read/evidence or read/value disagreement is a contract defect', async () => {
	expect(await verdict({ 'A.types.ts': GOOD }, readDone, [true])).toBe('contract-defect');
	const lying = { ...readDone, read: [{ path: 'done', equals: true }] };
	expect(await verdict({ 'A.types.ts': GOOD }, lying, [true])).toBe('contract-defect');
	const unused = { value: { id: 'a', done: false }, compiles: true };
	expect(await verdict({ 'A.types.ts': GOOD }, unused as never, ['a'])).toBe('contract-defect');
}, 30_000);

test('type lane: file not owned is a contract defect; no typeCheck is not-expressible', async () => {
	const sources = unit({ 'A.types.ts': GOOD });
	const other = unit({ 'B.types.ts': GOOD })[0];
	const notOwned = await proveTypeOnlyRow('t.unit', row(other, readDone), sources);
	expect(notOwned.verdict).toBe('contract-defect');
	const bare = { ...row(sources[0], readDone), typeCheck: undefined };
	const none = await proveTypeOnlyRow('t.unit', bare, sources);
	expect(none.verdict).toBe('not-expressible');
	expect(none.reason).toBe('type row has no typeCheck data');
}, 30_000);

test('type lane considers every unit source (9a): type in a later file, errors in any file', async () => {
	const later = unit({ 'A.types.ts': 'export type Other = string;\n', 'B.types.ts': GOOD });
	const proven = await proveTypeOnlyRow('t.unit', row(later[1], readDone), later);
	expect(proven.verdict).toBe('proven');
	const broken = unit({ 'A.types.ts': 'export type Other = Nope;\n', 'B.types.ts': GOOD });
	const refused = await proveTypeOnlyRow('t.unit', row(broken[1], readDone), broken);
	expect(refused.verdict).toBe('refused');
}, 30_000);

test('type lane valueExports proves an erased module and refuses runtime exports', async () => {
	const check = (file: string) => ({
		...row(file, {}),
		evidence: { lane: 'node' as const, values: [0] },
		typeCheck: { file: rel(file), valueExports: [] }
	});
	const erased = unit({ 'A.types.ts': GOOD });
	expect((await proveTypeOnlyRow('t.unit', check(erased[0]), erased)).verdict).toBe('proven');
	const leaky = unit({ 'A.types.ts': `${GOOD}export const leak = 1;\n` });
	expect((await proveTypeOnlyRow('t.unit', check(leaky[0]), leaky)).verdict).toBe('refused');
}, 30_000);
