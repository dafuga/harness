import type { BrowserAction, BrowserCheck, BrowserTarget } from './browserRowTypes';
import type { CheckMaker, Rec } from './pipelineFixture.types';
import type { TextCheckKind } from './pageText.types';

/** A fixture field the browser lane cannot map exactly; the row becomes not-expressible. */
export class FixtureGap extends Error {
	constructor(
		readonly field: string,
		detail: string
	) {
		super(`fixture.${field}: ${detail}`);
		this.name = 'FixtureGap';
	}
}

export function record(value: unknown, field: string, keys: string[]): Rec {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) {
		throw new FixtureGap(field, 'must be an object.');
	}
	const extra = Object.keys(value).filter((k) => !keys.includes(k));
	if (extra.length) throw new FixtureGap(field, `unsupported key(s) ${extra.join(', ')}.`);
	return value as Rec;
}

export function str(value: unknown, field: string, nullable = false): string | null {
	if (typeof value === 'string') return value;
	if (nullable && (value === null || value === undefined)) return null;
	throw new FixtureGap(field, `must be a string${nullable ? ' or null' : ''}.`);
}

function target(step: Rec, field: string, required: boolean): BrowserTarget | undefined {
	const role = str(step.role, `${field}.role`, true);
	const name = str(step.name, `${field}.name`, true);
	const selector = str(step.selector, `${field}.selector`, true);
	if (role && selector) throw new FixtureGap(field, 'role and selector together are ambiguous.');
	if (name !== null && !role) throw new FixtureGap(`${field}.name`, 'a name needs a role.');
	if (role) return name !== null ? { role, name } : { role };
	if (selector) return { selector };
	if (required) throw new FixtureGap(field, 'needs a role or selector target.');
	return undefined;
}

function noTarget(step: Rec, field: string): void {
	if (target(step, field, false)) throw new FixtureGap(field, 'this kind takes no target.');
}

const ACTION_KEYS = ['do', 'role', 'name', 'selector', 'value'];

const ACTIONS: Record<string, (s: Rec, f: string) => BrowserAction> = {
	click: (s, f) => {
		if (s.value !== null && s.value !== undefined)
			throw new FixtureGap(`${f}.value`, 'click takes no value.');
		return { kind: 'click', target: target(s, f, true)! };
	},
	fill: (s, f) => ({
		kind: 'fill',
		target: target(s, f, true)!,
		value: str(s.value, `${f}.value`)!
	}),
	select: (s, f) => ({
		kind: 'selectOption',
		target: target(s, f, true)!,
		value: str(s.value, `${f}.value`)!
	}),
	press: (s, f) => {
		const t = target(s, f, false);
		const key = str(s.value, `${f}.value`)!;
		return t ? { kind: 'press', key, target: t } : { kind: 'press', key };
	}
};

export function mapAction(raw: unknown, field: string): BrowserAction {
	const step = record(raw, field, ACTION_KEYS);
	const make = ACTIONS[String(step.do)];
	if (!make) throw new FixtureGap(`${field}.do`, `unsupported action ${JSON.stringify(step.do)}.`);
	return make(step, field);
}

function expectOf(
	step: Rec,
	field: string,
	type: 'string' | 'number' | 'boolean',
	nullable = false
) {
	const value = step.expect;
	if (type === 'number' && typeof value === 'number' && !Number.isInteger(value)) {
		throw new FixtureGap(`${field}.expect`, 'must be an integer.');
	}
	if (typeof value === type || (nullable && value === null)) return value;
	throw new FixtureGap(`${field}.expect`, `must be a ${type}${nullable ? ' or null' : ''}.`);
}

function of(step: Rec, field: string): string {
	return str(step.of, `${field}.of`)!;
}

function noOf(step: Rec, field: string): void {
	if (step.of !== null && step.of !== undefined)
		throw new FixtureGap(`${field}.of`, 'unused here.');
}

const textRead =
	(kind: TextCheckKind): CheckMaker =>
	(s, f) => ({ kind, target: target(s, f, true)!, equals: expectOf(s, f, 'string') as string });

const DOM_READS: Record<string, CheckMaker> = {
	count: (s, f) => ({
		kind: 'count',
		target: target(s, f, true)!,
		equals: expectOf(s, f, 'number') as number
	}),
	text: textRead('text'),
	textStartsWith: textRead('textStartsWith'),
	textContains: textRead('textContains'),
	value: (s, f) => ({
		kind: 'value',
		target: target(s, f, true)!,
		equals: expectOf(s, f, 'string') as string
	}),
	visible: (s, f) => ({
		kind: 'visible',
		target: target(s, f, true)!,
		equals: expectOf(s, f, 'boolean') as boolean
	})
};

const STATE_READS: Record<string, CheckMaker> = {
	calls: (s, f) => ({
		kind: 'callCount',
		name: of(s, f),
		equals: expectOf(s, f, 'number') as number
	}),
	lastCallFirstArgument: (s, f) => ({
		kind: 'lastCallFirstArgument',
		name: of(s, f),
		equals: s.expect
	}),
	bound: (s, f) => ({ kind: 'bound', name: of(s, f), equals: s.expect }),
	path: (s, f) => (
		noOf(s, f),
		{ kind: 'location', field: 'pathnameAndSearch', equals: expectOf(s, f, 'string') as string }
	),
	historyAdded: (s, f) => (
		noOf(s, f),
		{ kind: 'historyDelta', equals: expectOf(s, f, 'number') as number }
	)
};

const CHECK_KEYS = ['read', 'role', 'name', 'selector', 'of', 'expect'];

export function mapCheck(raw: unknown, field: string): BrowserCheck {
	const step = record(raw, field, CHECK_KEYS);
	const read = String(step.read);
	if (!('expect' in step)) throw new FixtureGap(`${field}.expect`, 'is required.');
	if (read === 'attribute') {
		const equals = expectOf(step, field, 'string', true) as string | null;
		return { kind: 'attr', target: target(step, field, true)!, name: of(step, field), equals };
	}
	if (DOM_READS[read]) {
		noOf(step, field);
		return DOM_READS[read](step, field);
	}
	if (!STATE_READS[read])
		throw new FixtureGap(`${field}.read`, `unsupported read ${JSON.stringify(step.read)}.`);
	noTarget(step, field);
	return STATE_READS[read](step, field);
}
