// @harness-uid u_h2cj5iwl23
import { checkAssertionTable } from './sourceContractBindings';
import { isDeepStrictEqual } from 'node:util';
import type { Draft, Shape, WriterWork } from './pipeline.types';

export function checkShapes(owner: string, actual: Shape[], expected: string[]): void {
	const names = new Set(expected);
	for (const shape of actual) {
		if (!names.delete(shape.name))
			throw new Error(
				`${owner}: unexpected or duplicate shape "${shape.name}". Publish exactly these names: ${JSON.stringify(expected)}.`
			);
		uniqueNames(
			shape.parameters.map(({ name }) => name),
			shape.name + ' parameter'
		);
		uniqueNames(
			shape.events.map(({ name }) => name),
			shape.name + ' event'
		);
		if (Buffer.byteLength(JSON.stringify(shape)) > 1_500)
			throw new Error(`${owner}: shape "${shape.name}" exceeds 1,500 bytes.`);
	}
	if (names.size) throw new Error(`${owner}: missing shapes ${[...names].join(', ')}.`);
}

export function checkDraft(draft: Draft, work: WriterWork): void {
	// Fixture data is run by the script, not read by the builder, so it is outside the size limit.
	const sized = (key: string, value: unknown) => (key === 'fixture' ? undefined : value);
	if (Buffer.byteLength(JSON.stringify(draft, sized)) > 12_000)
		throw new Error('Contract draft exceeds 12,000 bytes.');
	checkBehavior(draft, work);
	if (work.sourceBindings) {
		checkAssertionTable(draft, work.sourceBindings);
		if (
			process.env.HARNESS_RUN_D_EVIDENCE === '1' &&
			draft.exampleTests.some((row) => !row.evidence)
		)
			throw new Error('Every assertion row requires structured lane, values and throws evidence.');
	}
	checkCopies(draft, work);
	checkStates(draft);
	checkItems(draft);
	checkRequests(draft, work);
}

export function behaviorCues(source: string) {
	const cues = {
		errors: /\b(?:throw new|Promise\.reject)\b/,
		defaults: /\?\?|\b(?:defaultValue|fallback)\b/,
		normalization:
			/\.(?:trim|normalize|toLowerCase|toUpperCase)\(|\b(?:decodeURIComponent|normalizePath)\(/,
		deduplication: /\b(?:deduplicat\w*|duplicates?)\b|\bnew Set\s*\(/i,
		dependencies: /\bimport\s+(?!type\b)[^;]*?\bfrom\s+['"]/
	};
	return Object.fromEntries(
		Object.entries(cues).flatMap(([kind, pattern]) => {
			const match = pattern.exec(source);
			return match ? [[kind, match[0].trim().slice(0, 100)]] : [];
		})
	);
}

function checkBehavior(draft: Draft, work: WriterWork): void {
	if (!work.behaviorCues) return;
	if (!draft.behavior)
		throw new Error('Fresh contract needs a source-grounded behavior checklist.');
	for (const [field, cue] of Object.entries(work.behaviorCues)) {
		const review = draft.behavior[field as keyof typeof draft.behavior];
		if (!review || /^(?:none\b|n\/a\b|not applicable\b)/i.test(review.trim()))
			throw new Error(`Behavior checklist ${field} must address pinned source cue "${cue}".`);
	}
}

function checkCopies(draft: Draft, work: WriterWork): void {
	if (draft.provides.length !== work.provides.length || draft.uses.length !== work.uses.length)
		throw new Error(`Expected ${work.provides.length} provides and ${work.uses.length} uses.`);
	for (const shape of work.provides) {
		const actual = draft.provides.find(({ name }) => name === shape.name);
		if (!isDeepStrictEqual(actual, shape))
			throw new Error('provides must match the owner-published shape: ' + JSON.stringify(shape));
	}
	for (const edge of work.uses) {
		const actual = draft.uses.find(
			({ owner, shape }) => owner === edge.owner && shape.name === edge.shape.name
		);
		if (!isDeepStrictEqual(actual, edge))
			throw new Error('uses must match this owner-published connection: ' + JSON.stringify(edge));
	}
}

function checkStates(draft: Draft): void {
	const states = new Set(draft.states.map(({ id }) => id));
	uniqueNames(
		draft.states.map(({ id }) => id),
		'state'
	);
	uniqueNames(
		draft.exampleTests.map(({ title }) => title),
		'example test title'
	);
	const uncovered = new Set(states);
	for (const test of draft.exampleTests) {
		if (!states.has(test.state))
			throw new Error(`Example "${test.title}" references unknown state "${test.state}".`);
		uncovered.delete(test.state);
	}
	if (uncovered.size) throw new Error('States without example tests: ' + [...uncovered].join(', '));
}

function checkItems({ contract }: Draft) {
	for (const section of ['inputs', 'outputs', 'errors'] as const) {
		uniqueNames(
			contract[section].map(({ name }) => name),
			section + ' item'
		);
		for (const item of contract[section]) {
			if (!item.description?.trim())
				throw new Error(`${section} item "${item.name}" needs a description.`);
		}
	}
}

function checkRequests(draft: Draft, work: WriterWork): void {
	if (!work.canRequestChanges && draft.requests.length)
		throw new Error('Arbitration is closed. Use the published shapes.');
	uniqueNames(
		draft.requests.map(({ owner, shape }) => owner + '/' + shape.name),
		'change request'
	);
	for (const request of draft.requests) {
		const { owner, shape } = request;
		checkShapes(owner, [shape], [shape.name]);
		const current = work.uses.find(
			(edge) => edge.owner === owner && edge.shape.name === shape.name
		);
		if (!current || isDeepStrictEqual(current.shape, shape))
			throw new Error(
				`Request for ${owner}/${shape.name} must propose a change to a consumed connection.`
			);
	}
}

export function uniqueNames(names: string[], label: string) {
	const once = new Set<string>();
	for (const name of names) {
		if (once.has(name)) throw new Error(`Duplicate ${label}: "${name}".`);
		once.add(name);
	}
}
