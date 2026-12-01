import { existsSync, realpathSync, statSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import type { NodeSsrSpec } from './shadowTypes';
import { parseBuilds, parseFunctions, parseModules, StandInGap } from './standInSchema';
import type {
	BuiltProp,
	ModuleStandIn,
	Placed,
	SsrStandIns,
	StandInFault,
	StandInOwner
} from './standIns.types';

const DEFECT = 'contract-defect';

/** The absolute path of a repo-relative file a stand-in names; it must exist inside the repo. */
function repoFile(owner: StandInOwner, file: string, field: string): string {
	const abs = resolve(owner.root, file);
	if (!abs.startsWith(owner.root + sep)) {
		throw new StandInGap(field, `${file} leaves the repository.`, DEFECT);
	}
	if (!existsSync(abs) || !statSync(abs).isFile()) {
		const hint = 'give the repo-relative file with its real extension';
		throw new StandInGap(field, `${file} does not exist (${hint}).`, DEFECT);
	}
	return realpathSync(abs);
}

function real(path: string): string {
	return existsSync(path) ? realpathSync(path) : path;
}

function ownedBy(owner: StandInOwner, abs: string): boolean {
	return (owner.owned ?? []).some((file) => real(file) === abs);
}

/**
 * A module SvelteKit provides (`$app/state`, `$env/dynamic/private`): it is no file of the
 * repository, so a stand-in names it by the very specifier the code imports.
 */
export function isKitModule(file: string): boolean {
	return /^\$(app|env)\/[\w/-]+$/.test(file);
}

/** A row may not replace the code it checks: not the component, nor any file its unit owns. */
export function resolveModuleFiles(
	owner: StandInOwner,
	modules: ModuleStandIn[],
	field: string
): ModuleStandIn[] {
	const seen = new Set<string>();
	return modules.map((module, i) => {
		const at = `${field}[${i}].file`;
		if (isKitModule(module.file)) {
			if (seen.has(module.file)) throw new StandInGap(at, `${module.file} is given twice.`);
			seen.add(module.file);
			return module;
		}
		const abs = repoFile(owner, module.file, at);
		const why = 'a row may not replace the code it checks';
		if (abs === real(owner.component)) {
			throw new StandInGap(at, `${module.file} is the component under test; ${why}.`, DEFECT);
		}
		if (ownedBy(owner, abs)) {
			const detail = `${module.file} is owned by unit ${owner.unitId}; ${why}.`;
			throw new StandInGap(at, detail, DEFECT);
		}
		if (seen.has(abs)) throw new StandInGap(at, `${module.file} is given twice.`);
		seen.add(abs);
		return { ...module, file: abs };
	});
}

/** A built prop must come from code the row does not check. */
export function resolveBuildFiles(
	owner: StandInOwner,
	builds: BuiltProp[],
	field: string
): BuiltProp[] {
	return builds.map((build, i) => {
		const at = `${field}[${i}].file`;
		const abs = repoFile(owner, build.file, at);
		if (ownedBy(owner, abs)) {
			const detail = `${build.file} is owned by unit ${owner.unitId}; a build must call code the row does not check.`;
			throw new StandInGap(at, detail, DEFECT);
		}
		return { ...build, file: abs };
	});
}

export function standInFault(err: unknown): StandInFault {
	if (!(err instanceof StandInGap)) throw err;
	return { verdict: err.verdict, reason: `Cannot use ${err.message}` };
}

/** Validates the stand-in fields of a node render row before anything is loaded or rendered. */
export function planSsrStandIns(owner: StandInOwner, ssr: NodeSsrSpec): SsrStandIns | StandInFault {
	try {
		const props: unknown = ssr.props ?? {};
		if (typeof props !== 'object' || props === null || Array.isArray(props)) {
			throw new StandInGap('ssr.props', 'must be an object.');
		}
		const parsed = parseBuilds(ssr.builds, 'ssr.builds', props as Placed);
		const builds = resolveBuildFiles(owner, parsed, 'ssr.builds');
		const built = builds.map((build) => build.path);
		const functions = parseFunctions(ssr.functions, 'ssr.functions', props as Placed, built);
		const modules = resolveModuleFiles(
			owner,
			parseModules(ssr.modules, 'ssr.modules'),
			'ssr.modules'
		);
		return { functions, builds, modules };
	} catch (err) {
		return standInFault(err);
	}
}

/** Validates the `modules` of a browser row; the same rules as a node render row. */
export function planBrowserModules(
	owner: StandInOwner,
	raw: unknown
): ModuleStandIn[] | StandInFault {
	try {
		return resolveModuleFiles(owner, parseModules(raw, 'modules'), 'modules');
	} catch (err) {
		return standInFault(err);
	}
}
