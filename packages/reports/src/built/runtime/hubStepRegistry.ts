/// <reference types="vite/client" />
import { flattenHubAssemblyManifest } from './hubAssemblyRuntime';
import { expectedModule } from './hubAssemblySteps';
import type {
	HubAssemblyManifest,
	HubStepExecute,
	HubStepModuleMap,
	HubStepRegistryFailure,
	HubStepRegistryLoad
} from './hubStepRegistry.types';

/**
 * Every generated step module, discovered lazily. Loaders for modules the
 * manifest does not allowlist are never called, so unrelated factories and
 * any server-only sibling file stay unloaded in the browser bundle path.
 */
const discoveredStepModules: HubStepModuleMap = import.meta.glob<Record<string, unknown>>([
	'../../../../../output/built-factories/*/steps/*/*.ts',
	'!../../../../../output/built-factories/SyncHubTables/**'
]);

const stepModulePath = /^output\/built-factories\/([^/]+)\/steps\/([^/]+)\/([^/]+)\.ts$/;

/** The single execute export a generated step module for `step` must provide. */
export function expectedStepExport(step: string): string {
	const pascal = step
		.split('-')
		.filter((part) => part.length > 0)
		.map((part) => `${part[0]?.toUpperCase() ?? ''}${part.slice(1)}`)
		.join('');
	return `execute${pascal}`;
}

interface AllowlistEntry {
	factory: string;
	step: string;
	module: string;
}

function failure(
	entry: AllowlistEntry,
	code: HubStepRegistryFailure['code'],
	message: string
): HubStepRegistryFailure {
	return { factory: entry.factory, step: entry.step, module: entry.module, code, message };
}

function compareFailures(a: HubStepRegistryFailure, b: HubStepRegistryFailure): number {
	return (
		a.module.localeCompare(b.module) ||
		a.factory.localeCompare(b.factory) ||
		a.step.localeCompare(b.step) ||
		a.code.localeCompare(b.code)
	);
}

/**
 * Distinct non-route manifest steps as a module allowlist, sorted by module
 * path. Route bindings name no step module. A binding whose module does not
 * match its factory/step, or whose kind is unknown, fails closed here and
 * never reaches a loader.
 */
export function hubStepAllowlist(manifest: HubAssemblyManifest): {
	entries: AllowlistEntry[];
	failures: HubStepRegistryFailure[];
} {
	const byModule = new Map<string, AllowlistEntry>();
	const failures: HubStepRegistryFailure[] = [];
	for (const binding of flattenHubAssemblyManifest(manifest)) {
		if (binding.kind === 'route') continue;
		const entry: AllowlistEntry = {
			factory: binding.factory,
			step: binding.step,
			module: binding.module
		};
		if (binding.kind !== 'action' && binding.kind !== 'field') {
			failures.push(failure(entry, 'UNKNOWN_KIND', `unknown binding kind ${binding.kind}`));
			continue;
		}
		if (binding.module !== expectedModule(binding)) {
			failures.push(
				failure(entry, 'MODULE_MISMATCH', `module ${binding.module} does not match factory/step`)
			);
			continue;
		}
		byModule.set(binding.module, entry);
	}
	const entries = [...byModule.values()].sort((a, b) => a.module.localeCompare(b.module));
	return { entries, failures: failures.sort(compareFailures) };
}

/** Repo-relative `output/...` path for a glob key, or null when the key is not a step module. */
function normalizedModulePath(key: string): string | null {
	const marker = 'output/built-factories/';
	const at = key.indexOf(marker);
	if (at < 0) return null;
	const path = key.slice(at);
	return stepModulePath.test(path) ? path : null;
}

function splitModulePath(path: string): AllowlistEntry {
	const match = stepModulePath.exec(path);
	return { factory: match?.[1] ?? '', step: match?.[2] ?? '', module: path };
}

function normalizedLoaders(
	modules: HubStepModuleMap,
	failures: HubStepRegistryFailure[]
): ReadonlyMap<string, HubStepModuleMap[string]> {
	const loaders = new Map<string, HubStepModuleMap[string]>();
	for (const key of Object.keys(modules).sort()) {
		const path = normalizedModulePath(key);
		if (path === null) continue;
		if (loaders.has(path)) {
			failures.push(
				failure(splitModulePath(path), 'DUPLICATE_MODULE', `duplicate step module ${path}`)
			);
			continue;
		}
		loaders.set(path, modules[key] as HubStepModuleMap[string]);
	}
	return loaders;
}

async function loadEntry(
	entry: AllowlistEntry,
	loader: HubStepModuleMap[string] | undefined,
	steps: Record<string, HubStepExecute>,
	failures: HubStepRegistryFailure[]
): Promise<void> {
	if (!loader) {
		failures.push(
			failure(entry, 'STEP_MODULE_MISSING', `no discovered module for ${entry.module}`)
		);
		return;
	}
	let loaded: unknown;
	try {
		loaded = await loader();
	} catch {
		failures.push(failure(entry, 'STEP_MODULE_LOAD_FAILED', `failed to load ${entry.module}`));
		return;
	}
	const execute =
		loaded !== null && typeof loaded === 'object' && !Array.isArray(loaded)
			? (loaded as Record<string, unknown>)[expectedStepExport(entry.step)]
			: undefined;
	if (typeof execute !== 'function') {
		failures.push(
			failure(
				entry,
				'STEP_EXPORT_MISSING',
				`${entry.module} has no ${expectedStepExport(entry.step)} function`
			)
		);
		return;
	}
	steps[`${entry.factory}::${entry.step}`] = execute as HubStepExecute;
}

/**
 * Build the real step registry from a manifest and discovered module
 * loaders. Only allowlisted modules are loaded. The result holds a step only
 * when its module loaded and exported the expected execute function; every
 * other allowlisted step is reported in `failures`, sorted deterministically.
 */
export async function buildHubStepRegistry(
	manifest: HubAssemblyManifest,
	modules: HubStepModuleMap
): Promise<HubStepRegistryLoad> {
	const { entries, failures } = hubStepAllowlist(manifest);
	const loaders = normalizedLoaders(modules, failures);
	const steps: Record<string, HubStepExecute> = {};
	for (const entry of entries) {
		await loadEntry(entry, loaders.get(entry.module), steps, failures);
	}
	return { steps, failures: failures.sort(compareFailures) };
}

/** Build the registry from the Vite glob discovery over `output/built-factories`. */
export function loadHubStepRegistry(manifest: HubAssemblyManifest): Promise<HubStepRegistryLoad> {
	return buildHubStepRegistry(manifest, discoveredStepModules);
}
