// @harness-uid u_ude6avnxc2
import type { SourceIndex, Parsed } from './SourceIndexService.types';
export type { SourceIndex, Parsed } from './SourceIndexService.types';
import { extname } from 'node:path';
import type {
	ResolvedReference,
	SourceFile,
	SourceTree,
	TreeEntry
} from '../../../core/development-tooling/sourceTypes';
import type { UnitsConfig } from '../../../core/development-tooling/unitsConfig';
import {
	classifyPath,
	type PathClass
} from '../../../utils/development-tooling/classify-path/classifyPath';
import { resolveImport } from '../../../utils/development-tooling/resolveImport';
import { readUid } from '../../../utils/development-tooling/unitUid';
import { scanExports } from '../../../utils/development-tooling/scanExports';
import {
	type SourceLanguage,
	type SourceReference
} from '../../../utils/development-tooling/scanImports.types';

import { complexityCoverage } from './complexityCoverage';
import { scanComponent } from './scanComponent';
import { scanImports } from './scanImports';
import { sourceBlocks } from './sourceBlocks';
import { sourceExecution } from './sourceExecution';
import { atomicSyntax } from '../../../templates/development-tooling/atomicSyntax.js';
import { resolveComponentProps } from './ComponentPropsResolver';
import { scanStorage } from './scanStorage';

const languages: Record<string, SourceLanguage> = {
	'.ts': 'ts',
	'.tsx': 'ts',
	'.js': 'ts',
	'.jsx': 'ts',
	'.mjs': 'ts',
	'.cjs': 'ts',
	'.svelte': 'svelte',
	'.css': 'css'
};

const textExtensions = new Set([
	'.py',
	'.sh',
	'.sql',
	'.html',
	'.rs',
	'.toml',
	'.json',
	'.yml',
	'.c'
]);

/** Scans a source tree into per-file facts, reusing work for blobs it has already parsed. */
export class SourceIndexService {
	private readonly parsed = new Map<string, Parsed>();

	async index(tree: SourceTree, config: UnitsConfig): Promise<SourceIndex> {
		const entries = await tree.list();
		const paths = new Set(entries.map((entry) => entry.path));
		const read = boundedRead(tree);
		const files = await Promise.all(
			entries.map((entry) => this.file(entry, { config, paths }, read))
		);
		const kept = files.filter((file): file is SourceFile => file !== undefined);
		const current = new Set(kept.map((file) => cacheKey(file.hash, file.language, file.path)));
		for (const key of this.parsed.keys()) if (!current.has(key)) this.parsed.delete(key);
		const indexed = new Map(kept.map((file) => [file.path, file]));
		await resolveComponentProps(tree, indexed);
		return { revision: tree.revision, files: indexed };
	}

	private async file(
		entry: TreeEntry,
		context: { config: UnitsConfig; paths: Set<string> },
		read: SourceTree['read']
	): Promise<SourceFile | undefined> {
		const placed = classifyPath(entry.path, context.config);
		if (placed.classification === 'ignored') return undefined;
		const language = languages[extname(entry.path).toLowerCase()] ?? 'other';
		const parsed = await this.parse(read, entry, language);
		return {
			path: entry.path,
			hash: entry.hash,
			bytes: parsed.bytes,
			lines: parsed.lines,
			language,
			read: parsed.read,
			execution: parsed.execution,
			decisions: parsed.read ? complexityCoverage(entry.path, parsed.scripted) : 'unsupported',
			classification: placed.classification,
			workspace: placed.workspace,
			identity: placed.identity,
			...(parsed.uid ? { uid: parsed.uid } : {}),
			...(parsed.composition ? { composition: parsed.composition } : {}),
			...(parsed.storage?.length ? { storage: parsed.storage } : {}),
			references: parsed.references.map((reference) =>
				resolve(entry.path, reference, { placed, ...context })
			),
			blocks: parsed.blocks,
			exports: parsed.exports,
			errors: parsed.errors
		};
	}

	private async parse(
		read: SourceTree['read'],
		entry: TreeEntry,
		language: SourceLanguage
	): Promise<Parsed> {
		const key = cacheKey(entry.hash, language, entry.path);
		const cached = this.parsed.get(key);
		if (cached) return cached;
		const readable = language !== 'other' || textExtensions.has(extname(entry.path).toLowerCase());
		const parsed = readable ? parseText(await read(entry.path), language, entry.path) : empty;
		this.parsed.set(key, parsed);
		return parsed;
	}
}

/** Bound in-flight source reads while keeping Git batch reads and source-order results. */
function boundedRead(tree: SourceTree): SourceTree['read'] {
	let active = 0;
	const waiting: Array<() => void> = [];
	return async (path) => {
		if (active >= 256) await new Promise<void>((resolve) => waiting.push(resolve));
		else active++;
		try {
			return await tree.read(path);
		} finally {
			const next = waiting.shift();
			if (next) next();
			else active--;
		}
	};
}

function cacheKey(hash: string, language: SourceLanguage, path: string): string {
	const variant = language === 'other' ? extname(path).toLowerCase() : componentName(path);
	return `${hash}:${language}:${variant}`;
}

const empty: Parsed = {
	execution: 'unknown',
	bytes: 0,
	lines: 0,
	references: [],
	blocks: [],
	exports: [],
	errors: [],
	read: false,
	scripted: false
};

function parseText(code: string, language: SourceLanguage, path: string): Parsed {
	const scan = exportsOf(code, language, path);
	const syntax =
		language === 'svelte' && code.includes('@harness-tier') ? atomicSyntax(code) : undefined;
	return {
		...uidField(code),
		...(/(?:^|\/)models\/.*\.ts$/.test(path) && !path.endsWith('.types.ts')
			? { storage: scanStorage(code) }
			: {}),
		...(syntax?.tier
			? {
					composition: {
						level: syntax.tier as NonNullable<SourceFile['composition']>['level'],
						...(syntax.element ? { element: syntax.element } : {})
					}
				}
			: {}),
		execution: sourceExecution(code, language, path),
		bytes: Buffer.byteLength(code),
		lines: code.split('\n').length - (code.endsWith('\n') ? 1 : 0),
		references: scanImports(code, language),
		blocks: sourceBlocks(code, language),
		exports: scan.symbols,
		errors: scan.errors,
		read: true,
		scripted: language === 'other' && /<script\b/i.test(code)
	};
}

/** The uid a file announces, as the field the index keeps. */
function uidField(code: string): { uid?: string } {
	const uid = readUid(code);
	return uid ? { uid } : {};
}

function exportsOf(code: string, language: SourceLanguage, path: string) {
	if (language === 'ts') return scanExports(code);
	if (language === 'svelte') return scanComponent(code, componentName(path));
	return { symbols: [], errors: [] };
}

function componentName(path: string): string {
	return path.endsWith('.svelte') ? (path.split('/').at(-1)?.replace('.svelte', '') ?? '') : '';
}

function resolve(
	from: string,
	reference: SourceReference,
	context: { placed: PathClass; config: UnitsConfig; paths: Set<string> }
): ResolvedReference {
	const declared = context.config.references.find(
		(entry) => entry.from === from && entry.specifier === (reference.specifier ?? reference.detail)
	);
	const base = { via: reference.via, typeOnly: reference.typeOnly };
	if (declared?.to) return { ...base, path: declared.to };
	if (declared) return { ...base, external: declared.external ?? 'declared' };
	return resolveImport(from, reference, {
		files: context.paths,
		workspaceRoot: context.placed.workspaceRoot
	});
}
