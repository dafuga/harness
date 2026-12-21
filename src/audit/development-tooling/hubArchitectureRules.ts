import { posix } from 'node:path';
import ts from 'typescript';
import { parseScript, readImports, resolveImport } from './hubArchitectureGraph';
import type { HubSources } from './hubArchitecture.types';

const EXEMPT = /(^|\/)(configs|initializers|adapters)\/|\.config\.ts$|\.d\.ts$/;
const ROUTE = /\/routes\/(.*\/)?\+[^/]+\.(ts|svelte)$|\/hooks[^/]*\.ts$/;
const BRIDGE = /(^|\/)adapters\//;
const IO_GLOBALS = new Set(['fetch', 'localStorage', 'sessionStorage', 'indexedDB']);
const IO_CLASSES = new Set(['WebSocket', 'EventSource']);

/** @pure True for a file named after a registered factory, or inside that factory's folder. */
export function isFactoryPart(path: string, factoryNames: readonly string[]): boolean {
	const segments = path.toLowerCase().split('/');
	return factoryNames.some((name) => {
		const factory = name.toLowerCase();
		const base = segments[segments.length - 1];
		return base.startsWith(`${factory}.`) || segments.slice(0, -1).includes(factory);
	});
}

/** @pure True for a component, or a script file that sits beside its component. */
export function isComponentPart(sources: HubSources, path: string): boolean {
	if (path.endsWith('.svelte')) return true;
	const folder = posix.dirname(path);
	const stem = posix.basename(path).split('.')[0];
	return sources.files.has(`${folder}/${stem}.svelte`);
}

function hasRuntime(tree: ts.SourceFile): boolean {
	return tree.statements.some(
		(node) =>
			ts.isClassDeclaration(node) ||
			ts.isFunctionDeclaration(node) ||
			ts.isVariableStatement(node) ||
			ts.isEnumDeclaration(node) ||
			ts.isExpressionStatement(node) ||
			ts.isExportAssignment(node)
	);
}

function contains(tree: ts.Node, test: (node: ts.Node) => boolean): boolean {
	return (
		test(tree) || Boolean(ts.forEachChild(tree, (child) => contains(child, test) || undefined))
	);
}

function isBranch(node: ts.Node): boolean {
	return (
		ts.isIfStatement(node) ||
		ts.isIterationStatement(node, false) ||
		ts.isSwitchStatement(node) ||
		ts.isTryStatement(node)
	);
}

function isNetworkOrStorage(node: ts.Node): boolean {
	if (ts.isNewExpression(node)) return IO_CLASSES.has(node.expression.getText());
	if (ts.isCallExpression(node))
		return /^((window|globalThis)\.)?fetch$|sendBeacon$/.test(node.expression.getText());
	return (
		ts.isPropertyAccessExpression(node) &&
		ts.isIdentifier(node.expression) &&
		IO_GLOBALS.has(node.expression.text)
	);
}

function importsFactory(sources: HubSources, path: string, tree: ts.SourceFile): boolean {
	return readImports(tree).some((next) => {
		if (next.typeOnly) return false;
		const target = resolveImport(sources, path, next.specifier);
		return Boolean(target && isFactoryPart(target, sources.factoryNames));
	});
}

/** @pure A component that talks to the network, storage or (unless it is a page) a factory. */
export function breaksUiRule(sources: HubSources, path: string): boolean {
	if (ROUTE.test(path) || !isComponentPart(sources, path)) return false;
	const tree = parseScript(path, sources.files.get(path) ?? '');
	if (contains(tree, isNetworkOrStorage)) return true;
	return !/Page\.[^/]*$/.test(path) && importsFactory(sources, path, tree);
}

/** @pure Behaviour outside a factory or component, or a route or bridge that does more than pass on. */
export function breaksLogicRule(sources: HubSources, path: string): boolean {
	const tree = parseScript(path, sources.files.get(path) ?? '');
	if (ROUTE.test(path) || BRIDGE.test(path)) return !BRIDGE.test(path) && contains(tree, isBranch);
	if (EXEMPT.test(path) || !hasRuntime(tree)) return false;
	return !isFactoryPart(path, sources.factoryNames) && !isComponentPart(sources, path);
}
