// @harness-uid u_kw7hf3onif
import { readFile, writeFile } from 'node:fs/promises';
import { join, posix } from 'node:path';
import { z } from 'zod';
import { findCropRow, findRow } from './componentRegistry';
import type { PlanMark, PlanMarks, RegistryPort, RegistryRow } from './componentRegistry.types';

/** What marking reads of a plan part: a published plan's part and a fresh plan's row both fit. */
export interface MarkablePart {
	name: string;
	kind?: string;
	id?: string;
	layoutRole?: string;
	source?: string | null;
	decision?: string;
	designMatch?: string | null;
	plannedBy?: string;
	backdrop?: boolean;
	variant?: string | null;
	crop?: string;
}

/** A plan as marking reads it: its page, its sections, its shared parts and its layout rows. */
export interface MarkablePlan {
	name: string;
	main: MarkablePart[];
	shared: MarkablePart[];
	layout?: MarkablePart[];
}

const words = (name: string) => name.match(/[A-Za-z0-9]+/g) ?? [];
const pascal = (name: string) =>
	words(name)
		.map((word) => word[0].toUpperCase() + word.slice(1))
		.join('');

/** Pure: the component a shared part is built as: a layout part's id, or its name in one word. */
export const sharedName = (part: MarkablePart) =>
	part.kind === 'layout' ? (part.id ?? pascal(part.name)) : pascal(part.variant ?? part.name);

/** The folder a package keeps its shared components and layout parts in. */
const sharedFolder = (pkg: string) =>
	`${pkg === '.' ? '' : pkg + '/'}src/components/shared-primitives`;

/** Pure: where a shared part's file stands in a package: the plan's `source`, or under its name. */
export function sharedTarget(pkg: string, part: MarkablePart): string {
	const raw =
		part.kind === 'layout' || (part.designMatch && part.decision !== 'adapt')
			? part.designMatch
					?.split('/')
					.at(-1)
					?.replace(/\.svelte$/i, '')
			: undefined;
	const match = raw ? pascal(raw) : undefined;
	return part.source ?? posix.join(sharedFolder(pkg), `${match ?? sharedName(part)}.svelte`);
}

/** A top bar is no part since 3 Dec 2026: no build makes it, so no plan lists it. */
const dropped = (part: MarkablePart) => part.layoutRole === 'top-bar';

const matchRow = (rows: RegistryRow[], target: string, crop?: string) =>
	findRow(rows, target) ?? (crop ? findCropRow(rows, target, crop) : undefined);

function unlistedMark(
	part: MarkablePart,
	target: string,
	at: MarkContext,
	named: { part: string; backdrop?: boolean }
): PlanMark {
	if (at.exists?.(target))
		return {
			...named,
			component: sharedName(part),
			target,
			owner: 'this checkout',
			mark: 'reuse-existing'
		};
	if (part.decision === 'reuse-planned' && part.plannedBy) {
		const component = part.designMatch ? pascal(part.designMatch) : sharedName(part);
		return { ...named, component, target, owner: part.plannedBy, mark: 'reuse-planned' };
	}
	return { ...named, component: sharedName(part), target, owner: at.page, mark: 'new-shared' };
}

function markShared(part: MarkablePart, rows: RegistryRow[], at: MarkContext): PlanMark {
	const target = sharedTarget(at.package, part);
	const row = matchRow(rows, target, part.crop);
	const named = { part: part.name, ...(part.backdrop ? { backdrop: true } : {}) };
	if (!row) return unlistedMark(part, target, at, named);
	const listed = { ...named, component: row.component, target: row.target, owner: row.owner };
	if (row.status !== 'EXISTING')
		return { ...listed, mark: row.owner === at.page ? 'new-shared' : 'reuse-planned' };
	const pin = {
		...(row.branch ? { branch: row.branch } : {}),
		...(row.commit ? { commit: row.commit } : {})
	};
	return { ...listed, mark: 'reuse-existing', ...pin };
}

/** The page a plan is for, its package, and which files its checkout holds already. */
export interface MarkContext {
	page: string;
	package: string;
	exists?: (path: string) => boolean;
}

/**
 * Pure: every part of a plan against the shared-component list. A shared or layout part is
 * reuse-existing when the list (or this checkout) has it, reuse-planned when another page's plan
 * proposed it first, new-shared when this page is the first to need it; a section and the page
 * are page-specific, unless the list names an existing component under the section's own name.
 */
export function markPlan(plan: MarkablePlan, rows: RegistryRow[], at: MarkContext): PlanMark[] {
	const layout = (plan.layout ?? []).filter((part) => !dropped(part));
	const shared = [...layout.map((part) => ({ ...part, kind: 'layout' })), ...plan.shared];
	const prefix = plan.name.replace(/Page$/, '');
	const section = (part: MarkablePart): PlanMark => {
		const own = { name: part.name === plan.name ? plan.name : prefix + pascal(part.name) };
		const row = findRow(rows, sharedTarget(at.package, { ...own, variant: own.name }));
		const bound =
			row?.status === 'EXISTING' ? markShared({ ...own, variant: own.name }, rows, at) : undefined;
		return bound ? { ...bound, part: part.name } : { part: part.name, mark: 'page-specific' };
	};
	return [...plan.main.map(section), ...shared.map((part) => markShared(part, rows, at))];
}

/**
 * Mark a plan and write what it adds to the list: every new-shared part becomes PLANNED under
 * this page, first writer wins. A part another plan wrote first in the same moment is read again
 * and comes back reuse-planned.
 */
export async function markSharedParts(
	port: RegistryPort,
	plan: MarkablePlan,
	at: MarkContext
): Promise<PlanMarks> {
	const targets = markPlan(plan, [], at).flatMap((mark) => (mark.target ? [mark.target] : []));
	let rows = await port.view(targets);
	let marks = markPlan(plan, rows, at);
	let lost = false;
	for (const mark of marks.filter((row) => row.mark === 'new-shared')) {
		const seen = findRow(rows, mark.target!);
		if (seen?.status === 'PLANNED') continue;
		const claim = { component: mark.component!, target: mark.target!, files: [mark.target!] };
		if (!(await port.plan(claim, seen))) lost = true;
	}
	if (lost) {
		rows = await port.view(targets);
		marks = markPlan(plan, rows, at);
	}
	return { schemaVersion: 1, page: at.page, package: at.package, marks };
}

/** Where a plan run keeps its marks, beside its `run.json`. */
export const planMarksPath = (folder: string) => posix.join(folder, 'shared-components.json');

const mark = z.object({
	part: z.string(),
	mark: z.enum(['reuse-existing', 'reuse-planned', 'new-shared', 'page-specific']),
	component: z.string().optional(),
	target: z.string().optional(),
	owner: z.string().optional(),
	branch: z.string().optional(),
	commit: z.string().optional(),
	backdrop: z.boolean().optional()
});
const marksFile = z.object({
	schemaVersion: z.literal(1),
	page: z.string(),
	package: z.string(),
	marks: z.array(mark)
});

export async function writePlanMarks(root: string, folder: string, marks: PlanMarks) {
	const path = planMarksPath(folder);
	await writeFile(join(root, path), JSON.stringify(marks, null, 2) + '\n');
	return path;
}

/** The marks a plan run was given; undefined for a plan from before marks, which builds as before. */
export async function readPlanMarks(root: string, folder: string): Promise<PlanMarks | undefined> {
	const text = await readFile(join(root, planMarksPath(folder)), 'utf8').catch(() => undefined);
	return text === undefined ? undefined : marksFile.parse(JSON.parse(text));
}

/** Pure: a plan with each part's mark on it, as the build reads them part by part. */
export function withPlanMarks<
	Part extends { name: string },
	Plan extends { main: Part[]; shared: Part[]; layout?: Part[] }
>(plan: Plan, marks: PlanMarks | undefined): Plan {
	if (!marks) return plan;
	const by = new Map(marks.marks.map((row) => [row.part, row]));
	const fold = (parts: Part[]) =>
		parts.map((part) => (by.has(part.name) ? { ...part, registry: by.get(part.name) } : part));
	const layout = plan.layout ? { layout: fold(plan.layout) } : {};
	return { ...plan, main: fold(plan.main), shared: fold(plan.shared), ...layout };
}
