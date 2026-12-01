// @harness-uid u_ro56hhmobe
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Options } from 'prettier';
import { format } from 'prettier/standalone';
import * as estree from 'prettier/plugins/estree';
import * as typescript from 'prettier/plugins/typescript';
import type {
	PlannedFile,
	WriteFilesOptions,
	FileWriteResult
} from '../../../core/development-tooling/files.types';
import { writePlannedFiles } from './writePlannedFiles';

const styleKeys = [
	'useTabs',
	'tabWidth',
	'singleQuote',
	'semi',
	'trailingComma',
	'printWidth',
	'bracketSpacing',
	'arrowParens'
] as const;

/**
 * Writes generator output with its TypeScript in the project's own style, so a long name cannot
 * leave a file that fails the project's format check. `.prettierrc` is read as JSON only, so no
 * project code runs. A project without a readable one keeps the template text.
 */
export async function writeGeneratedFiles(
	root: string,
	files: PlannedFile[],
	options: WriteFilesOptions = {}
): Promise<FileWriteResult[]> {
	const style = await projectStyle(root);
	const styled = style ? await Promise.all(files.map((file) => formatted(file, style))) : files;
	return writePlannedFiles(root, styled, options);
}

async function projectStyle(root: string): Promise<Options | undefined> {
	try {
		const config = JSON.parse(await readFile(join(root, '.prettierrc'), 'utf8')) as Options;
		return Object.fromEntries(
			styleKeys.filter((key) => key in config).map((key) => [key, config[key]])
		);
	} catch {
		return undefined;
	}
}

async function formatted(file: PlannedFile, style: Options): Promise<PlannedFile> {
	if (!file.path.endsWith('.ts')) return file;
	const options = { ...style, parser: 'typescript', plugins: [typescript, estree] };
	return { ...file, contents: await format(file.contents, options) };
}
