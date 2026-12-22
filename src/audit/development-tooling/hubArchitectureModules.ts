import ts from 'typescript';
import {
	parseScript,
	readImports,
	resolveImport
} from '../../commands/development-tooling/factory-command/FactoryReferenceCheckFactory.graph';
import type { HubSources } from './hubArchitecture.types';

export const MODULE_FOLDER = 'packages/factory-runtime/src/workflows/factory-line/modules/';
const DESIGN_LIST = `${MODULE_FOLDER}factoryModules.ts`;

/** The `file` of every module in the module design list. */
function designedModules(sources: HubSources): Set<string> {
	const listed = new Set<string>();
	const visit = (node: ts.Node) => {
		if (
			ts.isPropertyAssignment(node) &&
			node.name.getText() === 'file' &&
			ts.isStringLiteral(node.initializer)
		)
			listed.add(node.initializer.text);
		ts.forEachChild(node, visit);
	};
	visit(parseScript(DESIGN_LIST, sources.files.get(DESIGN_LIST) ?? ''));
	return listed;
}

/** True when the module folder imports the file and nothing else does, tests aside. */
function folderOnly(sources: HubSources, path: string): boolean {
	const name = path.slice(path.lastIndexOf('/') + 1).replace(/\.ts$/, '');
	const importers = [...sources.files].filter(
		([from, contents]) =>
			from !== path &&
			!/(^|\/)tests?\//.test(from) &&
			contents.includes(name) &&
			readImports(parseScript(from, contents)).some(
				(next) => resolveImport(sources, from, next.specifier) === path
			)
	);
	return importers.length > 0 && importers.every(([from]) => from.startsWith(MODULE_FOLDER));
}

/** @pure A designed shared module, or a helper that only the module folder imports. */
export function isSharedModule(sources: HubSources, path: string): boolean {
	if (!path.startsWith(MODULE_FOLDER)) return false;
	return designedModules(sources).has(path) || folderOnly(sources, path);
}
