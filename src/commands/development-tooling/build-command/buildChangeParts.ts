// @harness-uid u_kw7hf3onif
import type { ChangeLookup, PartAction } from './buildChange.types';
import type { BuildPart, PlanPart, PublishedPlan } from './buildTask.types';

const actions: Record<string, PartAction | undefined> = {
	keep: 'keep',
	adapt: 'edit',
	replace: 'replace'
};
const unique = (files: string[]) => [...new Set(files)];

/** New assertions go beside an existing test, never into it. */
const changeTest = (test: string) => test.replace(/\.test\.ts$/, '.change.test.ts');

/**
 * Pure: a plan is a change plan when a row names the existing source it keeps or adapts. A
 * shared layout part that names where it is makes no change plan: it is used as it is.
 */
export const changePlan = (plan: PublishedPlan) =>
	[...plan.main, ...plan.shared].some((part) => part.source && part.kind !== 'layout');

/**
 * Pure: the parts of a change plan. A kept unit gets no task, an adapted one is edited where
 * its registry unit lives, and only a part no unit fits is built new. Without a change plan the
 * parts are returned as they are: built from scratch.
 */
export function changedParts(plan: PublishedPlan, parts: BuildPart[], lookup: ChangeLookup) {
	if (!changePlan(plan)) return parts;
	const rows = new Map([...plan.main, ...plan.shared].map((row) => [row.name, row]));
	const changed = parts.map((part) =>
		part.kind === 'layout' ? part : changedPart(part, rows.get(part.name), lookup)
	);
	const kept = changed.filter((part) => part.action === 'keep');
	const testsOf = (rows: BuildPart[]) => rows.flatMap((part) => part.tests?.existing ?? []);
	return changed.map((part) => {
		if (part.action !== 'edit' || !part.tests) return part;
		// A kept part has no task of its own: its tests run with the edit that composes it.
		const below = part.kind === 'page' ? kept : kept.filter((row) => part.uses.includes(row.name));
		const existing = unique([...part.tests.existing, ...testsOf(below)]);
		return { ...part, tests: { ...part.tests, existing } };
	});
}

function changedPart(part: BuildPart, row: PlanPart = stub(part), lookup: ChangeLookup): BuildPart {
	const source = sourceOf(part, row, lookup);
	const action = actions[row.decision ?? 'adapt'];
	if (!source || !action || action === 'replace') return builtNew(part, row, lookup);
	const located = { ...locate(part, row, source, lookup), action };
	return action === 'keep' ? { ...located, reused: true } : editedPart(located, row, lookup);
}

/** A change plan without a row for its page still edits the page that is there. */
const sourceOf = (part: BuildPart, row: PlanPart, lookup: ChangeLookup) =>
	row.source ?? (part.kind === 'page' && lookup.exists(part.target) ? part.target : undefined);

/** The existing unit a row names: its file, the blob it starts from and its own tests. */
function locate(part: BuildPart, row: PlanPart, source: string, lookup: ChangeLookup): BuildPart {
	const own = row.tests ?? lookup.testsOf?.(source) ?? [];
	return {
		...part,
		target: source,
		unit: row.unit,
		base: lookup.blob?.(source),
		tests: { existing: own, users: [], added: [] }
	};
}

const stub = (part: BuildPart): PlanPart => ({ name: part.name, description: '', usedBy: [] });

/** An adapted unit is edited where it is; its new assertions get a file of their own. */
function editedPart(located: BuildPart, row: PlanPart, lookup: ChangeLookup): BuildPart {
	const test = changeTest(located.test);
	const shared = located.kind === 'component';
	const users = shared ? unique((row.users ?? []).flatMap((user) => user.tests)) : [];
	const edit: BuildPart = {
		...located,
		test,
		reused: false,
		module: row.unit ?? located.module,
		tests: { existing: located.tests!.existing, users, added: [test] },
		previousImage: row.previousImage,
		compatible: row.compatible,
		reason: row.reason
	};
	return { ...edit, refusal: editRefusal(edit, row, lookup) };
}

/** A new or replacing part is built from scratch, beside whatever exists and over nothing. */
function builtNew(part: BuildPart, row: PlanPart, lookup: ChangeLookup): BuildPart {
	const action = row.decision === 'replace' ? 'replace' : 'new';
	const taken = lookup.exists(part.target);
	const test = lookup.exists(part.test) ? changeTest(part.test) : part.test;
	const refusal = taken
		? `The plan calls ${part.component} ${action === 'new' ? 'new' : 'a replacement'}, but ${part.target} exists. Plan it as keep or adapt, or under a new name.`
		: undefined;
	return {
		...part,
		action,
		test,
		reused: false,
		reason: row.reason,
		variantOf: row.variantOf,
		refusal
	};
}

/** Why an edit cannot be queued: a shared unit changes only with its users and a compatible form named. */
function editRefusal(part: BuildPart, row: PlanPart, lookup: ChangeLookup) {
	const again = 'Plan the page again (harness plan page).';
	if (!lookup.exists(part.target))
		return `The plan adapts ${part.component} at ${part.target}, but that file is not in the tree. ${again}`;
	if (!part.module)
		return `The plan adapts ${part.component} but names no registry unit for ${part.target}. ${again}`;
	if (part.kind !== 'component') return undefined;
	if (!row.users)
		return `The plan adapts the shared ${part.component} but lists no users of it, so no user's tests can prove the change compatible. ${again}`;
	if (!row.compatible)
		return `The plan adapts the shared ${part.component} but states no compatible form of the change. ${again}`;
	return undefined;
}
