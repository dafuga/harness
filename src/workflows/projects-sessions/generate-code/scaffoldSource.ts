// @harness-uid u_gze65qn66u
import { posix } from 'node:path';
import type { PlannedFile } from '../../../core/development-tooling/files';
import { componentFiles, viewFiles } from '../../../templates/development-tooling/appPieces';
import { pieceFiles } from '../../../templates/development-tooling/pieces';
import type { ScaffoldSourceInput } from './scaffoldSource.types';

const markup = (files: PlannedFile[]) =>
	files.find((file) => file.path.endsWith('.svelte'))!.contents;

/**
 * Pure: the Svelte source `harness generate` writes for a component or a view, for a caller that
 * places the file at its own path. With an atom library it carries the tier line, atom calls and
 * the library's path from that file; without one it is the plain template.
 */
export function scaffoldSource(input: ScaffoldSourceInput): string {
	const { kind, name, level, path, atoms } = input;
	if (!atoms) return markup(kind === 'view' ? viewFiles(name) : componentFiles(name));
	const source = markup(
		kind === 'view' ? pieceFiles('view', name) : pieceFiles('component', name, { level })
	);
	const library = posix.relative(posix.dirname(path), atoms);
	const directive = `<!-- @harness-atoms ${library.startsWith('.') ? library : './' + library} -->`;
	return source.replace(/<!-- @harness-atoms \S+ -->/, directive);
}
