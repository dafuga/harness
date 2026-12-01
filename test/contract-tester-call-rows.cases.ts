import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { LockedEvidence, LockedRow } from '../scripts/contract-tester/shadowTypes';

export const UNIT = 'fixture.calls';
export const FILE = 'src/calls.ts';

const calls = `
import { NotFoundError } from './errors';
export function add(a: number, b: number) { return a + b; }
export function profile(id: string) { return { id, name: 'Ada' }; }
export function profileExtra(id: string) { return { id, name: 'Ada', admin: false }; }
export function profileMissing(id: string) { return { id }; }
export function stamp() { return { at: new Date(0), bytes: new Uint8Array([1, 2]), note: undefined }; }
export function handle() { return { close() {} }; }
export function spin() { for (;;) {} }
export function never() { return new Promise(() => {}); }
export async function later(value: number) { return value * 2; }
export function keyId(key: { id: string }) { return key.id; }
export function lookup(id: string) { throw new NotFoundError('No user ' + id + '.'); }
export function lookupWrongMessage(id: string) { throw new NotFoundError('Missing ' + id + '.'); }
export function lookupNamed(id: string) {
	const error = new Error('No user ' + id + '.');
	error.name = 'NotFoundError';
	throw error;
}
type Deps = { fetchUser(id: string): Promise<{ name: string } | null>; log(text: string): void };
export class UserService {
	constructor(private deps: Deps) {}
	async greet(id: string) {
		const user = await this.deps.fetchUser(id);
		if (!user) throw new NotFoundError('No user ' + id + '.');
		this.deps.log('greeted ' + id);
		return 'Hello ' + user.name;
	}
	async greetTwice(id: string) {
		await this.deps.fetchUser(id);
		return this.greet(id);
	}
}
`;

const files: Record<string, string> = {
	[FILE]: calls,
	'src/errors.ts': `export class NotFoundError extends Error { override name = 'NotFoundError'; }\n`,
	'src/aliased.ts': `import { add } from '$fix/calls';\nexport const sum = (a: number, b: number) => add(a, b);\n`,
	'src/outside.ts': `export const add = (a: number, b: number) => a + b;\n`,
	'dep/keys.ts': `export const makeKey = (seed: number) => ({ id: 'k' + seed, bytes: new Uint8Array([seed]) });\n`,
	'tsconfig.json': JSON.stringify({ compilerOptions: { paths: { '$fix/*': ['./src/*'] } } }),
	'specification/units/fixture.calls.json': JSON.stringify({
		id: UNIT,
		kind: 'service',
		owns: { source: [FILE, 'src/errors.ts', 'src/aliased.ts'] },
		dependencies: [{ unit: 'fixture.keys' }]
	}),
	'specification/units/fixture.keys.json': JSON.stringify({
		id: 'fixture.keys',
		kind: 'function',
		owns: { source: ['dep/keys.ts'] }
	})
};

/** A throwaway repository: one unit that owns a few source files, and one unit it depends on. */
export function makeCallFixture(): string {
	const root = realpathSync(mkdtempSync(join(tmpdir(), 'efbk7s-calls-')));
	for (const [path, text] of Object.entries(files)) {
		mkdirSync(dirname(join(root, path)), { recursive: true });
		writeFileSync(join(root, path), text);
	}
	return root;
}

/** A locked row whose free text says nothing useful, so only `invoke` can decide it. */
export function row(caseId: string, invoke?: unknown, evidence?: LockedEvidence): LockedRow {
	const text = { arrange: 'see data', call: 'see data', assert: 'see data' };
	return { caseId, kind: 'state', ...text, evidence: evidence ?? { lane: 'node' }, invoke };
}

export function writeTasks(root: string, name: string, rows: LockedRow[]): string {
	const dir = join(root, name);
	mkdirSync(dir, { recursive: true });
	const instructions = `Locked contract:\n${JSON.stringify({ exampleTests: rows })}`;
	writeFileSync(join(dir, 'task.json'), JSON.stringify({ module: UNIT, instructions }));
	return dir;
}

export const fn = (name: string, args: unknown[], expect: unknown, more: object = {}) => ({
	file: FILE,
	export: name,
	args,
	expect,
	...more
});

interface FakeData {
	replies?: unknown[];
	always?: unknown;
	expectCalls?: unknown[][];
}

/** `new UserService({ fetchUser, log }).<method>('u1')` with both dependencies faked. */
export function service(method: string, expect: unknown, fetchCalls?: unknown[][]) {
	const reply = { resolves: { name: 'Ada' } as unknown };
	const fakes: Record<'fetchUser' | 'log', FakeData> = {
		fetchUser: { replies: [reply, reply], ...(fetchCalls ? { expectCalls: fetchCalls } : {}) },
		log: { always: { returns: { $undefined: true } }, expectCalls: [['greeted u1']] }
	};
	return {
		file: FILE,
		export: 'UserService',
		construct: [{ fetchUser: { $fake: 'fetchUser' }, log: { $fake: 'log' } }],
		method,
		args: ['u1'],
		await: true,
		fakes,
		expect
	};
}

export const notFound = { throws: { class: 'NotFoundError', message: 'No user u1.' } };
