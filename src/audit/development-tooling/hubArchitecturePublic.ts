import ts from 'typescript';
import {
	parseScript,
	readImports,
	resolveImport
} from '../../commands/development-tooling/factory-command/FactoryReferenceCheckFactory.graph';
import { MODULE_FOLDER } from './hubArchitectureModules';
import type { HubSources } from './hubArchitecture.types';
import type { AuditFinding } from './types';

const MODULE = `${MODULE_FOLDER}checkAccess.ts`;
/** The only files whose guard may be open to everyone. Adding one is a reviewed change. */
export const PUBLIC_ACCESS_FILES: readonly string[] = [
	'packages/hub/src/lib/factories/DownloadsServerFactory.ts'
];

/** `checkAccess({ who: 'owner' | 'signed-in', ... })` written out, with nothing spread into it. */
function closedCall(node: ts.Node): boolean {
	const call = node.parent;
	if (!ts.isCallExpression(call) || call.expression !== node) return false;
	const [settings] = call.arguments;
	if (!settings || !ts.isObjectLiteralExpression(settings)) return false;
	if (!settings.properties.every((next) => ts.isPropertyAssignment(next))) return false;
	const who = settings.properties.filter(
		(next) => next.name?.getText().replace(/['"]/g, '') === 'who'
	) as ts.PropertyAssignment[];
	const value = who.length === 1 ? who[0]?.initializer : undefined;
	return !!value && ts.isStringLiteral(value) && ['owner', 'signed-in'].includes(value.text);
}

function isDisallowedImport(node: ts.ImportDeclaration): boolean {
	const clause = node.importClause;
	const bindings = clause?.namedBindings;
	if (!bindings || clause?.isTypeOnly) return false;
	if (ts.isNamespaceImport(bindings)) return node.moduleSpecifier.getText().includes('checkAccess');
	if (ts.isNamedImports(bindings))
		return bindings.elements.some((next) => next.propertyName?.text === 'checkAccess');
	return false;
}

/** Every use of the imported guard is a closed call; an alias, namespace or re-export is not. */
function onlyClosedUses(tree: ts.SourceFile, isModule: (name: string) => boolean): boolean {
	let closed = true;
	const visit = (node: ts.Node) => {
		if (ts.isImportDeclaration(node)) {
			if (isDisallowedImport(node)) closed = false;
			return;
		}
		// `export * from` the module would hand the guard on under another path.
		if (ts.isExportDeclaration(node) && !node.exportClause && node.moduleSpecifier)
			if (isModule((node.moduleSpecifier as ts.StringLiteral).text)) closed = false;
		if (ts.isIdentifier(node) && node.text === 'checkAccess' && !closedCall(node)) closed = false;
		ts.forEachChild(node, visit);
	};
	visit(tree);
	return closed;
}

/** @pure A file outside the list that could open its guard to everyone. */
export function publicAccessFindings(sources: HubSources): AuditFinding[] {
	return [...sources.files]
		.filter(([path]) => path !== MODULE && !/(^|\/)tests?\//.test(path))
		.filter(([path]) => !PUBLIC_ACCESS_FILES.includes(path))
		.flatMap(([path, contents]): AuditFinding[] => {
			if (!contents.includes('checkAccess')) return [];
			const tree = parseScript(path, contents);
			const isModule = (name: string) => resolveImport(sources, path, name) === MODULE;
			const uses = readImports(tree).some((next) => !next.typeOnly && isModule(next.specifier));
			return !uses || onlyClosedUses(tree, isModule)
				? []
				: [
						{
							rule: 'hub-architecture',
							path,
							message: "Only listed files may open check-access to everyone (who: 'public')."
						}
					];
		});
}
