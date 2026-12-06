// @harness-uid u_kw7hf3onif
import { existsSync } from 'node:fs';
import { join, posix } from 'node:path';
import { GitAdapter } from '../../../adapters/git-source-history/GitAdapter';
import { shortCommit } from '../../../../packages/reports/src/helpers/strings/shortCommit';
import { ExpectedCliError } from '../../../core/errors';
import {
	componentKey,
	findCropRow,
	findRow,
	mergeAliases,
	mergeNotes,
	normalizeName,
	packageOf
} from './componentRegistry';
import type {
	CropPicture,
	CropPlanPart,
	RegistryPort,
	RegistryRow,
	SharedListOptions
} from './componentRegistry.types';
import { sharedTarget, type MarkablePlan } from './componentRegistryPlan';
import { hydrateOwnerCrops, partCropSha } from './componentRegistryRead';

const pin = (row: RegistryRow) =>
	`${row.branch ?? 'no branch'}@${row.commit ? shortCommit(row.commit) : 'no commit'}`;

/** A row that is a component, not a reservation: it exists, or its ref holds a commit of it. */
const held = (row: RegistryRow) => row.status === 'EXISTING' || Boolean(row.commit);

/** Pure: where a component of another name would stand beside this file. */
export const aliasTargets = (file: string, aliases: string[]) =>
	aliases.map((name) => posix.join(posix.dirname(file), name + posix.extname(file)));

/** Pure: the rows the list holds directly under these alias names, in the file's package. */
export function aliasRows(rows: RegistryRow[], file: string, aliases: string[]): RegistryRow[] {
	const pkg = packageOf(file);
	const names = new Set(aliases.map(normalizeName).filter(Boolean));
	return rows.filter(
		(row) =>
			packageOf(row.target) === pkg &&
			componentKey(row.target) !== componentKey(file) &&
			names.has(normalizeName(row.target))
	);
}

/**
 * Pure: why an add may not give back the row an alias names, in one line with what to do. Only
 * the page that owns an empty PLANNED or failed reservation gives it back: undefined then.
 */
export function aliasRefusal(row: RegistryRow, page?: string): string | undefined {
	const { component: name, owner } = row;
	if (held(row))
		return `Not added: ${name} is ${row.status} under ${owner} at ${pin(row)}: an alias cannot stand for a component that exists. Run this add without the alias ${name}.`;
	if (owner === page) return undefined;
	const other = page ? `, not ${page}` : '';
	return `Not added: ${name} is ${row.status} under ${owner}${other}. Only ${owner} gives it back: run this add with --page ${owner}, or without the alias ${name}.`;
}

/** Remove each reservation as it was read; one that changed in between stays, and is named. */
export async function giveBack(port: RegistryPort, rows: RegistryRow[]): Promise<string[]> {
	const said: string[] = [];
	for (const row of rows) {
		const was = `${row.component} (${row.status} under ${row.owner})`;
		said.push(
			(await port.release(row))
				? `${was} was given back`
				: `${was} changed while it was read and is still reserved: run harness plan shared release ${row.target} --page ${row.owner}`
		);
	}
	return said;
}

/**
 * `harness plan shared release`: the owning page gives back a PLANNED or failed reservation.
 * Nothing to release is said and is no error; another page's reservation and an existing
 * component are refused with one line.
 */
export async function releaseReserved(port: RegistryPort, file: string, page: string) {
	const name = posix.basename(file).replace(/\.[^.]+$/, '');
	const row = (await port.view()).find((seen) => componentKey(seen.target) === componentKey(file));
	if (!row) return `${name} is not reserved: nothing to release.`;
	const { component, owner } = row;
	if (held(row))
		throw new ExpectedCliError(
			`Not released: ${component} is ${row.status} under ${owner} at ${pin(row)}. Only a PLANNED or failed reservation is released.`
		);
	if (owner !== page)
		throw new ExpectedCliError(
			`Not released: ${component} is ${row.status} under ${owner}, not ${page}. Only ${owner} releases it; to build it for ${page} instead, run harness plan shared take ${row.target} --page ${page}.`
		);
	if (!(await port.release(row)))
		throw new ExpectedCliError(
			`Not released: ${component} changed while it was read. Run the command again.`
		);
	return `${component} is released: ${page} no longer reserves it. Mark the plans that name it again (harness plan page <Page> --shared-only).`;
}

async function applyCropAlias(
	port: RegistryPort,
	matched: RegistryRow,
	info: { aliasName: string; page: string; crop: string }
) {
	if (!port.alias) return false;
	const note = `aliased ${info.aliasName} from ${info.page} (matching crop ${info.crop.slice(0, 12)})`;
	const ok = await port.alias(matched, info.aliasName, note);
	if (ok) {
		matched.aliases = mergeAliases(matched.aliases, [info.aliasName]);
		matched.note = mergeNotes(matched.note, note);
	}
	return ok;
}

const canAdoptMatch = (matched: RegistryRow | undefined, target: string, page: string) =>
	Boolean(
		matched &&
			matched.target !== target &&
			(matched.status === 'EXISTING' || (matched.status === 'PLANNED' && matched.owner !== page))
	);

async function reconcileSelfReservation(
	port: RegistryPort,
	rows: RegistryRow[],
	byName: RegistryRow,
	info: { aliasName: string; page: string; crop: string; key: string }
) {
	if (byName.owner !== info.page || byName.status === 'EXISTING' || byName.commit) return;
	const matched = findCropRow(rows, byName.target, info.crop, new Set([info.key]));
	if (!canAdoptMatch(matched, byName.target, info.page)) return;
	if (await applyCropAlias(port, matched!, info)) await port.release(byName);
}

async function reconcilePart(
	port: RegistryPort,
	rows: RegistryRow[],
	part: { target: string; key: string; aliasName: string; crop?: string },
	ctx: { page: string; ownKeys: Set<string>; exists: (target: string) => boolean }
) {
	if (!part.crop) return;
	const byName = findRow(rows, part.target);
	const info = { aliasName: part.aliasName, page: ctx.page, crop: part.crop, key: part.key };
	if (byName) {
		await reconcileSelfReservation(port, rows, byName, info);
		return;
	}
	if (ctx.exists(part.target)) return;
	const matched = findCropRow(rows, part.target, part.crop, ctx.ownKeys);
	if (matched) await applyCropAlias(port, matched, info);
}

/**
 * Reconcile plan parts whose crop matches an existing or planned component under another name,
 * adding the part's name as an alias with a registry note and releasing empty self-reservations.
 */
export async function reconcileMatchingCrops(
	root: string,
	port: RegistryPort,
	plan: MarkablePlan & {
		folder: string;
		pictures?: CropPicture[];
		shared: CropPlanPart[];
		layout?: CropPlanPart[];
	},
	at: { page: string; package: string }
): Promise<Map<string, string>> {
	const layout = (plan.layout ?? [])
		.filter((part) => part.layoutRole !== 'top-bar')
		.map((part) => ({ ...part, kind: 'layout' }));
	const parts = [...layout, ...plan.shared].map((part: CropPlanPart) => {
		const target = sharedTarget(at.package, part);
		const aliasName = posix.basename(target).replace(/\.[^.]+$/, '');
		const crop = partCropSha(root, plan.folder, part, plan.pictures);
		return { target, key: componentKey(target), aliasName, crop };
	});
	const crops = new Map(parts.flatMap((p) => (p.crop ? [[p.key, p.crop]] : [])));
	if (!crops.size || !port.alias) return crops;
	const rows = await port.view(parts.map((p) => p.target));
	hydrateOwnerCrops(root, rows);
	const ownKeys = new Set(parts.map((p) => p.key));
	const exists = (target: string) => existsSync(join(root, target));
	for (const part of parts)
		await reconcilePart(port, rows, part, { page: at.page, ownKeys, exists });
	return crops;
}

/** What a list command says of the component a file is: its name and the names plans also give it. */
export function fileClaim(file: string, options: SharedListOptions) {
	const component = posix.basename(file).replace(/\.[^.]+$/, '');
	const aliases = (options.alias ?? '')
		.split(',')
		.map((name) => name.trim())
		.filter(Boolean);
	return { component, target: file, files: [file], ...(aliases.length ? { aliases } : {}) };
}

/** Add a component a commit already holds to the list as EXISTING, pinned to that commit. */
export async function addExisting(
	root: string,
	port: RegistryPort,
	file: string,
	options: SharedListOptions
) {
	const claim = fileClaim(file, options);
	const names = claim.aliases ?? [];
	// A name a plan reserved is given back only by its own page, and only while it is empty.
	const seen = names.length ? await port.view(aliasTargets(file, names)) : [];
	const reserved = aliasRows(seen, file, names);
	const refusal = reserved.map((row) => aliasRefusal(row, options.page)).find(Boolean);
	if (refusal) throw new ExpectedCliError(refusal);
	const commit = options.commit ?? (await new GitAdapter(root).run(['rev-parse', 'HEAD']));
	const crop = reserved.find((row) => row.crop)?.crop;
	const shared = await port.passed({ ...claim, commit, ...(crop ? { crop } : {}) });
	const where = `${shared.branch}@${shortCommit(shared.commit)}`;
	const rest = shared.published ? '' : ' (not on the shared branch yet: push that branch)';
	const back = await giveBack(port, reserved);
	return [`${claim.component} is EXISTING at ${where}${rest}`, ...back].join('; ');
}

/** Wrap `port` so `plan()` records each part's crop hash alongside its reservation. */
export function withCropClaims(port: RegistryPort, crops: Map<string, string>): RegistryPort {
	if (!crops.size) return port;
	return {
		...port,
		plan: (claim, seen) => {
			const crop = claim.crop ?? crops.get(componentKey(claim.target));
			return port.plan(crop ? { ...claim, crop } : claim, seen);
		}
	};
}
