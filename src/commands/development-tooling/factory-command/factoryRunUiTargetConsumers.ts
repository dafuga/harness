import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { basename } from 'node:path';
import { blobAt, gitLocalRead, parsePreparedTargets, typeResolver } from './factoryRunUiTargetApiGit';
import { uiProps } from './factoryUiProps';

export interface TargetCallersToUpdate {
	target: string;
	addedProps: string[];
	removedProps: string[];
	callers: string[];
}

/** Find repo source files importing a replaced component (excluding tests and the target itself). */
export function findTargetConsumers(root: string, targetPath: string): string[] {
	const name = basename(targetPath, '.svelte');
	if (!name || !existsSync(root)) return [];
	try {
		const raw = execFileSync(
			'git',
			['-C', root, 'grep', '-l', '--fixed-strings', name, '--', 'packages/', 'src/'],
			{ encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 5000 }
		);
		const targetBase = targetPath.replace(/\.svelte$/, '');
		return raw
			.split(/\r?\n/)
			.map((l) => l.trim())
			.filter(
				(p) =>
					p &&
					p !== targetPath &&
					!p.startsWith(`${targetBase}.`) &&
					!/(?:^|\/)(?:test|tests|__tests__)\//.test(p) &&
					!/\.test\.[a-z]+$/i.test(p)
			)
			.sort();
	} catch {
		return [];
	}
}

/**
 * When a plan-replaced target already exists at planCommit with different props than the new plan,
 * the new plan wins and every other consumer of the component is listed as a caller to be updated.
 */
export function detectReplacedTargetCallers(
	root: string,
	planCommit: string,
	prepared: unknown,
	bindings: ReadonlyArray<{ component: string; kind: string; prop: string }>
): TargetCallersToUpdate[] {
	let paths: ReturnType<typeof parsePreparedTargets>;
	try {
		paths = parsePreparedTargets(prepared);
	} catch {
		return [];
	}
	const resolve = typeResolver(root, planCommit);
	const out: TargetCallersToUpdate[] = [];
	for (const [path, info] of paths) {
		if (!info.replacedPage) continue;
		const blob = blobAt(root, planCommit, path);
		if (!blob) continue;
		const oldSrc = new TextDecoder('utf-8', { fatal: true }).decode(gitLocalRead(root, 'cat-file', 'blob', blob));
		let oldPropNames: Set<string>;
		try {
			oldPropNames = new Set(uiProps(oldSrc, false, resolve, path).map((p) => p.name));
		} catch {
			oldPropNames = new Set();
		}
		const plannedNames = new Set(
			bindings.filter((b) => b.component === path && b.kind !== 'route').map((b) => b.prop)
		);
		const addedProps = [...plannedNames].filter((p) => !oldPropNames.has(p)).sort();
		const removedProps = [...oldPropNames].filter((p) => !plannedNames.has(p)).sort();
		if (!addedProps.length && !removedProps.length) continue;
		const callers = findTargetConsumers(root, path);
		if (callers.length) out.push({ target: path, addedProps, removedProps, callers });
	}
	return out;
}
