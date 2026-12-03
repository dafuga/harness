// @harness-uid u_a5tsnahw2t
import type { BrowserRowSpec } from './browserRowTypes';
import type { UntrustedValue } from './untrustedValue.types';
import { FixtureGap, mapAction, mapCheck, record, str } from './pipelineFixtureSteps';
import type { Answers, FixtureMapping } from './pipelineFixture.types';
export type { FixtureMapping } from './pipelineFixture.types';

const FIXTURE_KEYS = [
	'file',
	'props',
	'answers',
	'bindings',
	'children',
	'path',
	'actions',
	'checks'
];

function list(value: unknown, field: string): unknown[] {
	if (value === null || value === undefined) return [];
	if (!Array.isArray(value)) throw new FixtureGap(field, 'must be an array.');
	return value;
}

function parseJson(text: string, field: string): unknown {
	try {
		return JSON.parse(text);
	} catch {
		throw new FixtureGap(field, 'is not valid JSON text.');
	}
}

function packageDir(file: string): string {
	const match = /^packages\/([^/]+)\/.+\.svelte$/.exec(file);
	if (!match) throw new FixtureGap('file', `${file} is not a .svelte file under packages/<name>/.`);
	return `packages/${match[1]}`;
}

function mapProps(raw: unknown): Record<string, unknown> {
	const text = str(raw, 'props', true);
	if (text === null) return {};
	const props = parseJson(text, 'props');
	if (typeof props !== 'object' || props === null || Array.isArray(props)) {
		throw new FixtureGap('props', 'must be JSON text of an object.');
	}
	return props as Record<string, unknown>;
}

function addAnswer(out: Required<Answers>, raw: unknown, field: string, seen: Set<string>): void {
	const answer = record(raw, field, ['prop', 'how', 'value']);
	const prop = str(answer.prop, `${field}.prop`)!;
	if (seen.has(prop)) throw new FixtureGap(`${field}.prop`, `${prop} is answered twice.`);
	seen.add(prop);
	const value = str(answer.value, `${field}.value`, true);
	if (answer.how === 'records') {
		if (value !== null) throw new FixtureGap(`${field}.value`, 'records takes no value.');
		out.callbacks.push(prop);
	} else if (answer.how === 'returns' || answer.how === 'resolves') {
		out[answer.how][prop] = value === null ? undefined : parseJson(value, `${field}.value`);
	} else if (answer.how === 'rejects') {
		if (value === null) throw new FixtureGap(`${field}.value`, 'rejects needs an error message.');
		out.rejects[prop] = value;
	} else {
		throw new FixtureGap(`${field}.how`, `unsupported ${JSON.stringify(answer.how)}.`);
	}
}

function mapAnswers(raw: unknown): Required<Answers> {
	const out = { callbacks: [] as string[], returns: {}, resolves: {}, rejects: {} };
	const seen = new Set<string>();
	list(raw, 'answers').forEach((answer, i) => addAnswer(out, answer, `answers[${i}]`, seen));
	return out;
}

function mapPath(raw: unknown): string | undefined {
	const path = str(raw, 'path', true);
	if (path === null) return undefined;
	if (!path.startsWith('/')) throw new FixtureGap('path', 'must start with /.');
	return path;
}

function buildSpec(raw: unknown): BrowserRowSpec {
	const fixture = record(raw, 'fixture', FIXTURE_KEYS);
	const file = str(fixture.file, 'file')!;
	const bindings = list(fixture.bindings, 'bindings').map((b, i) => str(b, `bindings[${i}]`)!);
	const children = str(fixture.children, 'children', true);
	const checks = list(fixture.checks, 'checks').map((c, i) => mapCheck(c, `checks[${i}]`));
	if (!checks.length) throw new FixtureGap('checks', 'has no checks.');
	const path = mapPath(fixture.path);
	return {
		pkgDir: packageDir(file),
		componentFile: file,
		props: mapProps(fixture.props),
		...mapAnswers(fixture.answers),
		bindings,
		...(children !== null ? { snippets: { children } } : {}),
		...(path ? { path } : {}),
		actions: list(fixture.actions, 'actions').map((a, i) => mapAction(a, `actions[${i}]`)),
		checks
	};
}

/**
 * Converts the contract pipeline's browser `fixture` (pure data) into the browser lane's spec.
 * Anything that cannot be mapped exactly is a FixtureGap naming the field, never a guess.
 * Ownership of `file` is enforced by the browser host (a file the unit does not own is a defect).
 */
export function fixtureToBrowserSpec(raw: UntrustedValue): FixtureMapping {
	try {
		return { ok: true, spec: buildSpec(raw) };
	} catch (err) {
		if (err instanceof FixtureGap) return { ok: false, reason: `Cannot map ${err.message}` };
		throw err;
	}
}
