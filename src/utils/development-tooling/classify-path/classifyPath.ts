// @harness-uid u_6ds5upyt32
import type { PathClass } from './classifyPath.types';
import {
	budgetsLedger,
	defaultGlobalFiles,
	pathMatches,
	scenariosDirectory,
	unitsDirectory,
	workloadsDirectory,
	type UnitsConfig
} from '../../../core/development-tooling/unitsConfig';
import { unitIdentity } from './unitIdentity';

// These non-module inputs have direct file dependencies in the profile unlock tests.
const protectedBrowserSources = new Set([
	'deploy/container-browser/protected-chrome-health.py',
	'packages/desktop/ios/App/App/Info.plist',
	'packages/desktop/ios/App/App/Vault/Core/PrivateBrowserOfferSignature.swift'
]);

/** Decides how a repository-relative path participates in the unit graph. */
export function classifyPath(path: string, config: UnitsConfig): PathClass {
	const workspace = owningWorkspace(path, config);
	const relative = workspace.root === '.' ? path : path.slice(workspace.root.length + 1);
	const base = { workspace: workspace.name, workspaceRoot: workspace.root, relative };
	if (isRegistry(path)) return { ...base, classification: 'registry' };
	if (config.ignored.some((pattern) => pathMatches(path, pattern))) {
		return { ...base, classification: 'ignored' };
	}
	if (isGlobal(path, relative, config)) return { ...base, classification: 'global' };
	if (config.tests.some((pattern) => pathMatches(relative, pattern))) {
		return { ...base, classification: 'test' };
	}
	if (/^packages\/desktop\/ios\/.+\.(?:swift|xcodeproj\/project\.pbxproj)$/.test(path)) {
		return { ...base, classification: 'source' };
	}
	const identity = unitIdentity(relative, workspace.name);
	if (identity) return { ...base, classification: 'source', identity };
	if (isExtraSource(path, relative)) return { ...base, classification: 'source' };
	return { ...base, classification: 'other' };
}

function isExtraSource(path: string, relative: string): boolean {
	return (
		protectedBrowserSources.has(path) ||
		// Route-local modules participate in impact analysis without defining endpoints of their own.
		/^src\/routes\/.+\.(?:[cm]?[jt]sx?|svelte)$/.test(relative) ||
		// Factory targets are source even before a unit manifest supplies their identity.
		/^src\/built\/(?:pages|components)\/(?:[\w-]+\/)*[A-Z]\w*\.svelte$/.test(relative)
	);
}

function owningWorkspace(path: string, config: UnitsConfig): UnitsConfig['workspaces'][number] {
	const nested = config.workspaces
		.filter((workspace) => workspace.root !== '.' && path.startsWith(`${workspace.root}/`))
		.sort((left, right) => right.root.length - left.root.length);
	return nested[0] ?? config.workspaces.find((workspace) => workspace.root === '.') ?? rootSpace;
}

const rootSpace = { name: '', root: '.' };

// Published plans live below either the factory run or its local staging directory.
function isFactoryRecord(path: string): boolean {
	if (path === 'build.json' || path === 'component-registry.json') return true;
	const run =
		/^(?:output\/factory-runs\/[\w-]+|\.cache\/harness(?:\/[\w-]+)?)\/[\w-]+\/files\/output\/build-plans\//;
	const plan =
		/^[\w-]+\/run-\d+\/(?:check\.json|parts-sheet\.png|plan\.(?:json|md|txt)|run\.json)$/;
	const prefix = run.exec(path);
	return !!prefix && plan.test(path.slice(prefix[0].length));
}

function isRegistry(path: string): boolean {
	return (
		isFactoryRecord(path) ||
		path.startsWith(`${unitsDirectory}/`) ||
		path.startsWith(`${scenariosDirectory}/`) ||
		/^specification\/bug-classes\/[a-z0-9-]+\.json$/.test(path) ||
		path === budgetsLedger
	);
}

function isGlobal(path: string, relative: string, config: UnitsConfig): boolean {
	return (
		defaultGlobalFiles.includes(relative) ||
		path.startsWith(`${workloadsDirectory}/`) ||
		config.global.some((pattern) => pathMatches(path, pattern))
	);
}

export type { PathClass } from './classifyPath.types';
