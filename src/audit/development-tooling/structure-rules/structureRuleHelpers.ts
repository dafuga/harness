import type { AuditFinding } from '../types';

/** A SvelteKit parameter: `[id]`, rest `[...path]`, optional `[[lang]]`, each with `=matcher`. */
const routeParameter =
	/^(?:\[(?:\.\.\.)?[A-Za-z0-9_-]+(?:=[A-Za-z0-9_]+)?\]|\[\[[A-Za-z0-9_-]+(?:=[A-Za-z0-9_]+)?\]\])$/;

// A split component keeps per-page examples in a `<Part>.examples/` folder beside it.
const factoryRoot =
	/^(?:(?:output\/)?designs\/factories|output\/(?:build-plans\/factories|built-factories))$/;

export function isAllowedFolderName(segment: string, parents: string[] = []): boolean {
	if (factoryRoot.test(parents.join('/')) && /^[A-Z][A-Za-z0-9_]*$/.test(segment)) return true;
	return (
		(/^[A-Z][A-Za-z0-9]*\.examples$/.test(segment) &&
			`/${parents.join('/')}/`.includes('/src/components/')) ||
		['.codex', '.agents', '.github'].includes(segment) ||
		/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(segment) ||
		/^[a-z0-9]+(?:[-.][a-z0-9]+)*\.spec\.ts$/.test(segment) ||
		routeParameter.test(segment) ||
		/^\([a-z0-9]+(?:-[a-z0-9]+)*\)$/.test(segment)
	);
}

export function isRootTypeScriptFile(file: string): boolean {
	return !file.includes('/') && /\.tsx?$/.test(file);
}

export function pathSegments(path: string): string[] {
	return path.replace(/\/$/, '').split('/');
}

export function auditPlanningFiles(files: string[], artifacts: Set<string>): AuditFinding[] {
	return files.flatMap((path) => {
		const match =
			/^(src\/(?:pages|shells|components|functions|configs|services)\/[^/]+)\/(?:plan\.json$|(?:designs|threads)\/)/.exec(
				path
			);
		if (!match || artifacts.has(path)) return [];
		return [
			{
				path,
				rule: 'harness-source-structure',
				message: path.endsWith('/plan.json')
					? 'Planning metadata is invalid or its canonical identity cannot be verified.'
					: 'Planning artifact folders cannot contain implementation or unknown artifact shapes.'
			}
		];
	});
}
