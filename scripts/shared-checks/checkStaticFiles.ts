// @harness-uid u_sbz3zzk4fx
import { classifyPath } from '../../src/utils/accounts-access/classify-path/classifyPath';
import { inCheckedPackage } from './checkPackages';
import type { SharedCheck } from './sharedCheck.types';

const staticFile = /\.[cm]?[jt]sx?$/;

/** Lint and type-check changed files, except those a package check already covers. */
export function changedStaticFiles(
	paths: string[],
	config: Parameters<typeof classifyPath>[1]
): SharedCheck[] {
	const byWorkspace = new Map<string, string[]>();
	for (const path of paths.filter((path) => staticFile.test(path) && !inCheckedPackage(path))) {
		const { workspaceRoot, relative } = classifyPath(path, config);
		const files = byWorkspace.get(workspaceRoot) ?? [];
		files.push(relative);
		byWorkspace.set(workspaceRoot, files);
	}
	return [...byWorkspace].flatMap(([cwd, files]) => {
		const lint = {
			id: `static:lint:${cwd}`,
			cwd,
			command: ['bun', 'x', '--no-install', 'eslint', '--no-warn-ignored', '--', ...files]
		};
		const typed = files.filter((path) => /\.[cm]?tsx?$/.test(path));
		const types = { id: `static:types:${cwd}`, cwd, command: ['tsc-files', ...typed] };
		return typed.length ? [lint, types] : [lint];
	});
}
