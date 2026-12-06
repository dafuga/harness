// @harness-uid u_sbz3zzk4fx
import { classifyPath } from '../../src/utils/accounts-access/classify-path/classifyPath';

/** Lint and type checks of the changed script and TypeScript files, one pair per workspace. */
export function changedStaticFiles(paths: string[], config: Parameters<typeof classifyPath>[1]) {
	const byWorkspace = new Map<string, string[]>();
	for (const path of paths.filter((path) => /\.[cm]?[jt]sx?$/.test(path))) {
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
