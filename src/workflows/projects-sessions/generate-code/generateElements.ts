// @harness-uid u_2lourf4ae2
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
	ensureParents,
	writePlannedFiles
} from '../../../adapters/development-tooling/planned-files/writePlannedFiles';
import { atomicComponentFiles } from '../../../templates/development-tooling/atomicComponents';
import { detectProjectKind } from './project';
import { fail } from '../../../core/development-tooling/errors';
import type { PlannedFile } from '../../../core/development-tooling/files.types';
import type { GenerateResult } from './generateCode.types';
import { atomLibrary } from './atomLibrary';

const atomUidLine = /^[\t ]*<!--[\t ]+@harness-uid[\t ]+u_[a-z2-7]{10}[\t ]+-->[\t ]*\r?\n/m;

/** Install the canonical native atom library without replacing a project's design system. */
export async function generateElements(
	input: { root?: string; force?: boolean } = {}
): Promise<GenerateResult> {
	const root = input.root ?? process.cwd();
	if (!['app', 'game'].includes(await detectProjectKind(root)))
		fail('Elements require a Harness app project.');
	if (atomLibrary(root) !== 'src/components/atoms')
		return {
			kind: 'elements',
			name: 'existing shared native atom library',
			writes: [],
			exportsUpdated: false
		};
	const files = await Promise.all(
		atomicComponentFiles().map((file) => preserveAtomUid(root, file))
	);
	await ensureParents(root, files);
	return {
		kind: 'elements',
		name: 'HTML and SVG atoms',
		writes: await writePlannedFiles(root, files, { force: input.force }),
		exportsUpdated: false
	};
}

async function preserveAtomUid(root: string, file: PlannedFile): Promise<PlannedFile> {
	if (!file.path.endsWith('.svelte')) return file;
	try {
		const existing = await readFile(join(root, file.path), 'utf8');
		const uidLine = atomUidLine.exec(existing)?.[0];
		if (!uidLine) return file;
		const contents =
			existing.replace(atomUidLine, '') === file.contents ? existing : uidLine + file.contents;
		return { ...file, contents };
	} catch (error) {
		if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return file;
		throw error;
	}
}
