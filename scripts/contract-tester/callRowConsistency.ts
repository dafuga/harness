import { isDeepStrictEqual } from 'node:util';
import { modeFault, stepsFault } from './callRowModes';
import type { FakeReply, InvokeSpec } from './callRowSchema.types';
import { scanMarkers } from './callRowValues';
import type { MarkerKind } from './callRowValues.types';
import type { LockedEvidence } from './shadowTypes';
import type { Marks, RowFault } from './callRowConsistency.types';

function replyData(reply: FakeReply): unknown[] {
	if ('returns' in reply) return [reply.returns];
	if ('resolves' in reply) return [reply.resolves];
	if ('throws' in reply) return reply.throws.construct ?? [];
	if ('rejects' in reply) return reply.rejects.construct ?? [];
	return [];
}

/** Data the call receives: arguments, constructor arguments and what the fakes answer. */
function inputData(spec: InvokeSpec): unknown[] {
	const fakes = Object.values(spec.fakes ?? {});
	const replies = fakes.flatMap((fake) => (fake.always ? [fake.always] : (fake.replies ?? [])));
	const steps = (spec.then ?? []).map((step) => ('set' in step ? step.value : step.args));
	const { locals, platform, event } = spec.request ?? {};
	const given = [spec.construct, spec.args, ...steps, locals, platform, event];
	return [...given, ...replies.flatMap(replyData)];
}

/** Data the row expects to see: results, observations and the arguments the fakes must receive. */
function expectedData(spec: InvokeSpec): unknown[] {
	const observed = (spec.expect.observe ?? []).flatMap((item) => [
		item.equals,
		typeof item.test === 'object' ? item.test.equalTo : undefined
	]);
	const calls = Object.values(spec.fakes ?? {}).map((fake) => fake.expectCalls);
	return [spec.expect.returns, ...observed, ...calls];
}

function collect(data: unknown): { marks: Marks; fault: string | null } {
	const marks: Marks = [];
	const fault = scanMarkers(data, (kind, raw) => marks.push({ kind, raw }));
	return { marks, fault };
}

const named = (marks: Marks, kind: MarkerKind) =>
	marks.filter((mark) => mark.kind === kind).map((mark) => String(mark.raw));

function refFault(spec: InvokeSpec, marks: Marks): string | null {
	const known = new Set<string>();
	for (const step of spec.prepare ?? []) {
		const early = named(collect([step.construct, step.args]).marks, '$ref').find(
			(path) => !known.has(path.split('.')[0])
		);
		if (early) return `Prepare step ${step.name} uses $ref ${early} before it is prepared.`;
		if (known.has(step.name)) return `Two prepare steps are named ${step.name}.`;
		known.add(step.name);
	}
	const unknown = named(marks, '$ref').find((path) => !known.has(path.split('.')[0]));
	return unknown ? `$ref ${unknown} names no prepare step.` : null;
}

function fakeFault(spec: InvokeSpec, used: Set<string>, expected: Marks): string | null {
	const fakes = spec.fakes ?? {};
	// Neither can be compared: a function has no value, and any two responses compare equal.
	const banned = expected.find((mark) => mark.kind === '$fake' || mark.kind === '$response');
	if (banned) return `An expectation cannot hold a ${banned.kind}.`;
	const missing = [...used].find((name) => !Object.hasOwn(fakes, name));
	if (missing) return `$fake ${missing} is not defined under fakes.`;
	const unused = Object.keys(fakes).find((name) => !used.has(name));
	if (unused) return `Fake ${unused} is defined but never passed to the call.`;
	const paths = (spec.expect.observe ?? []).map(({ value }) => value.split('.'));
	const stray = paths.find(([root, name]) => root === 'fakes' && !Object.hasOwn(fakes, name ?? ''));
	if (stray) return `Observation ${stray.join('.')} names no defined fake.`;
	const over = Object.entries(fakes).find(
		([, fake]) => fake.replies && (fake.expectCalls?.length ?? 0) > fake.replies.length
	);
	return over ? `Fake ${over[0]} expects more calls than it has replies.` : null;
}

function shapeFault(spec: InvokeSpec): string | null {
	const { expect } = spec;
	const roots = (expect.observe ?? []).map(({ value }) => value.split('.')[0]);
	const wantsResult = Object.hasOwn(expect, 'returns') || roots.includes('result');
	const wantsError = expect.throws !== undefined || roots.includes('error');
	if (wantsResult && wantsError) return 'The row expects both a result and a thrown error.';
	const constructs = spec.construct !== undefined && spec.method === undefined;
	if (constructs && (spec.args !== undefined || (wantsResult && !spec.then))) {
		return 'A construction without a method takes no args and can only be expected to throw.';
	}
	return stepsFault(spec);
}

function testFault(spec: InvokeSpec): string | null {
	const loose = (spec.expect.observe ?? []).find(
		(item) => item.test !== undefined && typeof item.equals !== 'boolean'
	);
	return loose ? `Observation ${loose.value} has a test, so equals must be true or false.` : null;
}

function lockedThrow(locked: unknown): { class: string; message: string } | null {
	if (typeof locked === 'string') {
		const at = locked.indexOf(': ');
		return at > 0 ? { class: locked.slice(0, at), message: locked.slice(at + 2) } : null;
	}
	const record = (locked ?? {}) as Record<string, unknown>;
	const name = record.className ?? record.name;
	if (typeof name !== 'string' || typeof record.message !== 'string') return null;
	return { class: name, message: record.message };
}

/** A locked `evidence.throws` must be the very error that `invoke.expect.throws` states. */
function lockedThrowFault(spec: InvokeSpec, evidence?: LockedEvidence): RowFault | null {
	const stated = evidence?.throws ?? false;
	if (stated === false) return null;
	const locked = lockedThrow(stated);
	if (!locked) return { gap: 'Cannot read the class and message of evidence.throws.' };
	const { throws } = spec.expect;
	if (throws?.class === locked.class && throws.message === locked.message) return null;
	return { defect: 'invoke.expect.throws does not state the error that evidence.throws locks.' };
}

/** Non-empty `evidence.values` must be the very list of values that `invoke.expect` checks. */
function lockedValuesFault(spec: InvokeSpec, evidence?: LockedEvidence): RowFault | null {
	const locked = Array.isArray(evidence?.values) ? evidence.values : [];
	if (locked.length === 0) return null;
	const { expect } = spec;
	const observed = expect.observe?.map((item) => item.equals);
	const values = observed ?? (Object.hasOwn(expect, 'returns') ? [expect.returns] : []);
	if (isDeepStrictEqual(values, locked)) return null;
	const detail = `${JSON.stringify(values)} against ${JSON.stringify(locked)}`;
	return { defect: `The values invoke.expect checks differ from evidence.values: ${detail}.` };
}

/** Checks that a schema-valid invoke spec is readable and does not contradict itself or the row. */
export function rowFault(spec: InvokeSpec, evidence?: LockedEvidence): RowFault | null {
	const prepared = (spec.prepare ?? []).flatMap((step) => [step.construct, step.args]);
	const input = collect([...inputData(spec), ...prepared]);
	const expected = collect(expectedData(spec));
	const unreadable = input.fault ?? expected.fault;
	const unusable = unreadable ?? modeFault(spec);
	if (unusable) return { gap: unusable };
	const defect =
		shapeFault(spec) ??
		testFault(spec) ??
		refFault(spec, [...input.marks, ...expected.marks]) ??
		fakeFault(spec, new Set(named(input.marks, '$fake')), expected.marks);
	if (defect) return { defect };
	return lockedThrowFault(spec, evidence) ?? lockedValuesFault(spec, evidence);
}
