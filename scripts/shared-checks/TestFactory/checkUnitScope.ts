/**
 * Which units a scope runs: `part` the named parts, `changed` what a change touches, `page`
 * everything once. LandFactory and `harness test units --scope` both select here.
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { typesPrefix } from '../../../src/commands/development-tooling/factory-command/LandFactory/landFactoryTypes';
import { hubUnits } from '../checkHubUnits';
import { checkGit } from '../checkGit';
import { graph } from '../checkUnitGraph';
import { unitJobs } from '../checkUnitJobs';
import type { UnitJob } from '../checkUnitProtocol.types';
import { lightJobs, safetySet } from './checkUnitLight';

export type Scope = 'part' | 'changed' | 'page';
const architecture = 'test/hub-architecture.test.ts';

export interface ScopeInput {
	jobs: UnitJob[];
	units: readonly { name: string; paths: readonly string[] }[];
	imports: ReadonlyMap<string, readonly string[]>;
	safety: readonly string[];
	/** Workspaces that have a type check, `root` included. */
	workspaces: readonly string[];
}

const source = /\.(?:[cm]?[jt]sx?|svelte|sh|swift|rs|py|sql)$/;
/** Settings change behaviour as much as code does: packages, the lockfile, Workers, the checks. */
const settings =
	/(^|\/)(package\.json|bun\.lockb?|wrangler\.\w+|tsconfig[\w.-]*\.json)$|^harness\.[\w.-]+\.json$/;

/** @pure The workspace a source or settings file belongs to; documents and data belong to none. */
function workspaceOf(file: string) {
	if (!source.test(file) && !settings.test(file)) return undefined;
	return /^packages\/([^/]+)\//.exec(file)?.[1] ?? 'root';
}

/**
 * @pure Safety tests of the changed areas. An area with no safety file of its own brings the whole
 * set, since the import graph does not follow package names into it; so do the root's settings.
 */
function safetyFor(input: ScopeInput, files: readonly string[]) {
	const areas = new Set(files.map(workspaceOf).filter((area) => area !== undefined));
	const covered = new Set(input.safety.map(workspaceOf));
	const rootSettings = files.some((file) => !file.startsWith('packages/') && settings.test(file));
	if (rootSettings || [...areas].some((area) => !covered.has(area))) return new Set(input.safety);
	const changed = new Set(files);
	const reaches = (test: string) => input.imports.get(test)?.some((file) => changed.has(file));
	return new Set(
		input.safety.filter(
			(test) => areas.has(workspaceOf(test)!) || changed.has(test) || reaches(test)
		)
	);
}

/** @pure Parts whose own files changed, or who import a changed file that no part owns. */
function partsTouched(input: ScopeInput, files: readonly string[]) {
	const changed = new Set(files);
	const owned = new Set(input.units.flatMap((unit) => unit.paths));
	const loose = new Set(files.filter((file) => !owned.has(file)));
	const uses = (path: string) => input.imports.get(path)?.some((child) => loose.has(child));
	return input.units
		.filter((unit) => unit.paths.some((path) => changed.has(path) || uses(path)))
		.map((unit) => unit.name);
}

/** @pure A part's own pictures and factory steps, and tests that import one of the files. */
function ownJobs(input: ScopeInput, parts: ReadonlySet<string>, files: ReadonlySet<string>) {
	const reads = (test: string) =>
		files.has(test) || !!input.imports.get(test)?.some((child) => files.has(child));
	return input.jobs.filter((job) => {
		if (job.testFile) return reads(job.testFile);
		if (job.shot) return parts.has(job.shot.part);
		if (job.factory) return parts.has(job.factory);
		return job.files.some((file) => files.has(file));
	});
}

/** @pure An unknown part name is an error, never an empty run. */
function checkNames(input: ScopeInput, parts: readonly string[]) {
	const known = new Set([
		...input.units.map((unit) => unit.name),
		...input.jobs.flatMap((job) => job.shot?.part ?? job.factory ?? [])
	]);
	const unknown = parts.filter((part) => !known.has(part));
	if (unknown.length) throw Error('Unknown parts: ' + unknown.join(', '));
}

/** @pure What was not run and why, so a narrow run is never read as a full one. */
function leftOut(input: ScopeInput, chosen: ReadonlySet<string>, scope: Scope) {
	const why =
		scope === 'part' ? 'not of the named parts' : 'not of a changed part or changed safety area';
	const rest = input.jobs.filter((job) => !chosen.has(job.id));
	const light = new Set(lightJobs([...rest], [...input.safety]).map((job) => job.id));
	const count = (what: string, reason: string, jobs: UnitJob[]) =>
		jobs.length ? [{ what, why: reason, count: jobs.length }] : [];
	const skipped = rest.filter((job) => light.has(job.id));
	return [
		...count(
			'pictures',
			why,
			skipped.filter((job) => job.shot)
		),
		...count(
			'tests and factory steps',
			why,
			skipped.filter((job) => !job.shot)
		),
		...count(
			'old tests',
			'outside the light and safety sets',
			rest.filter((job) => !light.has(job.id))
		)
	];
}

/** @pure The selection of one scope. */
export function pickScope(
	scope: Scope,
	input: ScopeInput,
	files: readonly string[],
	parts: readonly string[] = []
) {
	checkNames(input, parts);
	if (scope === 'part' && !parts.length) throw Error('Scope part needs the names of the parts');
	const light = { ...input, jobs: lightJobs([...input.jobs], [...input.safety]) };
	let jobs = light.jobs;
	let touched = [...parts];
	let types: readonly string[] = scope === 'page' ? input.workspaces : [];
	if (scope === 'part') {
		const own = input.units.filter((unit) => parts.includes(unit.name));
		jobs = ownJobs(light, new Set(parts), new Set(own.flatMap((unit) => unit.paths)));
	}
	if (scope === 'changed') {
		touched = [...new Set([...partsTouched(input, files), ...parts])];
		const safety = safetyFor(input, files);
		const direct = new Set(ownJobs(light, new Set(touched), new Set(files)));
		jobs = light.jobs.filter(
			(job) =>
				direct.has(job) ||
				(job.testFile && safety.has(job.testFile)) ||
				// Ten seconds, and it reads more than the import graph shows: it always runs.
				job.testFile === architecture
		);
		const areas = new Set(files.map(workspaceOf));
		types = input.workspaces.filter((name) => areas.has(name));
	}
	const units = jobs.map((job) => job.id);
	return {
		units,
		types: types.map((name) => typesPrefix + name),
		parts: scope === 'page' ? [] : touched,
		leftOut: leftOut(input, new Set(units), scope)
	};
}

function scopeInput(root: string): ScopeInput {
	const paths = checkGit(root, ['ls-files', '-z']).split('\0').filter(Boolean);
	const typed = (name: string) => {
		const file = join(root, name === 'root' ? '' : 'packages/' + name, 'package.json');
		return existsSync(file) && !!require(file).scripts?.typecheck;
	};
	const names = paths.flatMap((path) => /^packages\/([^/]+)\/package\.json$/.exec(path)?.[1] ?? []);
	return {
		jobs: unitJobs(root, undefined, true),
		units: hubUnits(root, paths),
		imports: graph(root, paths),
		safety: safetySet(root),
		workspaces: ['root', ...names].filter(typed)
	};
}

export function unitScope(
	root: string,
	scope: Scope,
	files: readonly string[],
	parts: readonly string[] = []
) {
	return pickScope(scope, scopeInput(root), files, parts);
}
