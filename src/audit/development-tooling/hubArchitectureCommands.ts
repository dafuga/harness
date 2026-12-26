import { posix } from 'node:path';
import ts from 'typescript';
import {
	parseScript,
	readImports,
	resolveImport
} from '../../commands/development-tooling/factory-command/FactoryReferenceCheckFactory.graph';
import { breaksLogicRule, hasBranch } from './hubArchitectureRules';
import type { HubSources } from './hubArchitecture.types';

/** Command files behind design, plan, build (with its refine loop), test, land and check-factories. */
export const COMMAND_ENTRIES = [
	'src/commands/planning-collaboration/DesignCommand.ts',
	'src/commands/development-tooling/BuildCommand.ts',
	'src/commands/development-tooling/factory-command/factoryReferenceCli.ts',
	'src/commands/projects-sessions/LandCommand.ts'
];
/**
 * Tracker code the old land command loaded. Landing no longer loads it, but it is not cleaned up,
 * so it stays checked from the two files that command called. Not the whole tracker command.
 */
export const KEPT_ROOTS = [
	'src/commands/projects-sessions/tracker-command/fetchNativeTracker.ts',
	'src/commands/projects-sessions/tracker-command/runNativeTracker.ts',
	'src/services/projects-sessions/tracker-native-runtime-service/trackerAskOptionsRule.ts'
];
const COMMAND_SHELL = /^src\/commands\/(.*\/)?[^/]+(Command|Cli)\.ts$/;
const COMMAND_CODE = /^(src|scripts)\//;

/** A script started by path is loaded too, though nothing imports it. */
function spawnedScripts(sources: HubSources, path: string, tree: ts.SourceFile): string[] {
	const found: string[] = [];
	const visit = (node: ts.Node) => {
		if (ts.isStringLiteralLike(node) && node.text.endsWith('.ts')) {
			const fromRoot = node.text.replace(/^\.\//, '');
			const beside = posix.join(posix.dirname(path), node.text);
			const target = [fromRoot, beside].find(
				(next) => next.startsWith('scripts/') && sources.files.has(next)
			);
			if (target) found.push(target);
		}
		ts.forEachChild(node, visit);
	};
	visit(tree);
	return found;
}

/** @pure Files under src/ and scripts/ that those commands and the kept roots load or start. */
export function commandFiles(sources: HubSources): Set<string> {
	const seen = new Set<string>();
	const queue = [...COMMAND_ENTRIES, ...KEPT_ROOTS].filter((path) => sources.files.has(path));
	while (queue.length) {
		const path = queue.pop() as string;
		if (seen.has(path)) continue;
		seen.add(path);
		const tree = parseScript(path, sources.files.get(path) ?? '');
		const imported = readImports(tree).flatMap((next) => {
			const target = next.typeOnly ? undefined : resolveImport(sources, path, next.specifier);
			return target && COMMAND_CODE.test(target) ? [target] : [];
		});
		queue.push(...imported, ...spawnedScripts(sources, path, tree));
	}
	return seen;
}

/** @pure Behaviour outside a factory; a command file may only pass the request on. */
export function breaksCommandRule(sources: HubSources, path: string): boolean {
	return COMMAND_SHELL.test(path) ? hasBranch(sources, path) : breaksLogicRule(sources, path);
}

/** @pure Lines of one source file. */
export function lineCount(sources: HubSources, path: string): number {
	return (sources.files.get(path) ?? '').trimEnd().split('\n').length;
}

/** @pure Every loose command file with its size, so new code cannot hide in a listed one. */
export function commandViolations(sources: HubSources): Record<string, number> {
	return Object.fromEntries(
		[...commandFiles(sources)]
			.filter((path) => breaksCommandRule(sources, path))
			.sort()
			.map((path) => [path, lineCount(sources, path)])
	);
}
