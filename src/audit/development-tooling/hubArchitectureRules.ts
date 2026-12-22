import { posix } from 'node:path';
import ts from 'typescript';
import {
	parseScript,
	readImports,
	resolveImport
} from '../../commands/development-tooling/factory-command/FactoryReferenceCheckFactory.graph';
import { isSharedModule } from './hubArchitectureModules';
import type { HubSources } from './hubArchitecture.types';

const EXEMPT = /(^|\/)(configs|initializers)\/|\.config\.ts$|\.d\.ts$/;
const ROUTE = /\/routes\/(.*\/)?\+[^/]+\.(ts|svelte)$|\/hooks[^/]*\.ts$/;
const BRIDGE = /(^|\/)adapters\//;
const MARKUP = /<(?!svelte:|script\b|style\b)[a-z][a-z0-9-]*[\s/>]/;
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

function runtimeTargets(sources: HubSources, path: string): string[] {
	const tree = parseScript(path, sources.files.get(path) ?? '');
	return readImports(tree).flatMap((next) => {
		const target = next.typeOnly ? undefined : resolveImport(sources, path, next.specifier);
		return target ? [target] : [];
	});
}

/** Follows plain modules (not other components) to a network or storage call, or to a factory. */
function reachesEffect(sources: HubSources, path: string, factoriesCount: boolean): boolean {
	const seen = new Set<string>();
	const queue = [path];
	while (queue.length) {
		const current = queue.pop() as string;
		if (seen.has(current)) continue;
		seen.add(current);
		if (current !== path && current.endsWith('.svelte')) continue;
		if (current !== path && isFactoryPart(current, sources.factoryNames)) {
			if (factoriesCount) return true;
			continue;
		}
		const tree = parseScript(current, sources.files.get(current) ?? '');
		if (contains(tree, isNetworkOrStorage)) return true;
		queue.push(...runtimeTargets(sources, current));
	}
	return false;
}

/** @pure Route markup with elements of its own is UI that no component owns. */
function routeMarkup(path: string, contents: string): boolean {
	const markup = contents.replace(/<(script|style)\b[\s\S]*?<\/\1>|<!--[\s\S]*?-->/g, '');
	return path.endsWith('.svelte') && MARKUP.test(markup);
}

/** @pure UI outside a component, or a component reaching the network, storage or a factory. */
export function breaksUiRule(sources: HubSources, path: string): boolean {
	if (ROUTE.test(path)) return routeMarkup(path, sources.files.get(path) ?? '');
	if (!isComponentPart(sources, path)) return false;
	return reachesEffect(sources, path, !/Page\.[^/]*$/.test(path));
}

/** @pure True when a file that should only pass a request on makes decisions. */
export function hasBranch(sources: HubSources, path: string): boolean {
	return contains(parseScript(path, sources.files.get(path) ?? ''), isBranch);
}

/** @pure Behaviour outside a factory, component or shared module, or a route or bridge that does more than pass on. */
export function breaksLogicRule(sources: HubSources, path: string): boolean {
	const tree = parseScript(path, sources.files.get(path) ?? '');
	if (ROUTE.test(path) || BRIDGE.test(path)) return contains(tree, isBranch);
	if (EXEMPT.test(path) || !hasRuntime(tree)) return false;
	if (isFactoryPart(path, sources.factoryNames) || isComponentPart(sources, path)) return false;
	return !isSharedModule(sources, path);
}
