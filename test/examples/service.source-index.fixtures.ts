import type { ExecutionCase } from './service.source-index.test.types';
import ts from 'typescript';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { CommitTreeAdapter } from '../../src/adapters/git-source-history/CommitTreeAdapter';
import { ComponentPropsResolver } from '../../src/services/development-tooling/source-index-service/ComponentPropsResolver';
import { SourceIndexService } from '../../src/services/development-tooling/source-index-service/SourceIndexService';
import { importedBinding } from '../../src/services/development-tooling/source-index-service/componentTypeBindings';
import type { SourceFile, SourceTree } from '../../src/core/development-tooling/sourceTypes';
import type { UnitsConfig } from '../../src/core/development-tooling/unitsConfig';
import type { ComponentManifest } from '../../src/core/development-tooling/unitTypes';
import { unitMeasurements } from '../../src/utils/development-tooling/unitMeasurements';
import { withTempRepo } from '../support/temporary';
import { expect } from '../verificationExpect';

const UNIT = 'service.source-index';

export const GRID_PATH = 'src/lib/components/evidence/EvidenceGrid.svelte';

export const units: UnitsConfig = {
	schemaVersion: 1,
	workspaces: [{ name: '', root: '.' }],
	tests: ['test/'],
	global: [],
	ignored: ['**/*.md'],
	references: []
};

export const EXECUTION_CASES: ExecutionCase[] = [
	[
		'interface-only TypeScript is declarative',
		'export interface EvidenceRow {\n\tid: string;\n}\n',
		'ts',
		'src/lib/reports/evidence.ts',
		'declarative'
	],
	[
		'a top-level const makes TypeScript runtime',
		'export const rowLimit = 50;\n',
		'ts',
		'src/lib/reports/limits.ts',
		'runtime'
	],
	[
		'TypeScript with parse diagnostics is unknown',
		'const = ;\n',
		'ts',
		'src/lib/reports/broken.ts',
		'unknown'
	],
	[
		'CSS is declarative without reading the code',
		'.row { color: red; }\n',
		'css',
		'src/styles/evidence.css',
		'declarative'
	],
	['Svelte is unknown', '<h1>Evidence</h1>\n', 'svelte', GRID_PATH, 'unknown']
];

export function meta(state: string, symbol: string) {
	return { unitId: UNIT, symbol, state, evidence: 'examples-cases', file: `${state}.json` };
}

export function errorName(run: () => unknown): string {
	try {
		run();
		return 'none';
	} catch (error) {
		return error instanceof Error ? error.name : 'non-error';
	}
}

export function fakeTree(files: Record<string, string>, revision = 'rev-1'): SourceTree {
	return {
		revision,
		list: async () => Object.keys(files).map((path) => ({ path, hash: `hash:${path}` })),
		read: async (path: string) => {
			if (!(path in files)) throw new Error(`unreadable: ${path}`);
			return files[path];
		}
	};
}

export function propsOf(source: string, path: string) {
	const tree = fakeTree({ [path]: source });
	return new ComponentPropsResolver(tree, new Map<string, SourceFile>()).inputs(
		path,
		'EvidenceGrid'
	);
}

export async function assertCommittedSourceSizes(): Promise<void> {
	await withTempRepo(async ({ root, git }) => {
		const source = 'counter.C';
		const unsupported = 'copy.unknown';
		const binary = 'data.bin';
		const code = '/* café */\nint count(int n) { return n > 0 ? n : 0; }\n';
		await writeFile(join(root, source), code);
		await writeFile(join(root, unsupported), code);
		await writeFile(join(root, binary), Buffer.from([0, 255, 10]));
		git('add', source, unsupported, binary);
		git('-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'fixture');
		await writeFile(join(root, source), 'uncommitted text');

		const tree = await CommitTreeAdapter.open(root, 'HEAD');
		const service = new SourceIndexService();
		await service.index(tree, units);
		const { files } = await service.index(tree, units);
		const manifest = {
			schemaVersion: 1,
			id: 'script.counter',
			kind: 'script',
			title: 'Counter',
			responsibility: 'Counts positive inputs.',
			responsibilityOrigin: 'declared',
			status: 'active',
			owns: { source: [source], symbols: [] },
			contract: { origin: 'declared', inputs: [], outputs: [], errors: [] },
			dependencies: [],
			runtime: { kind: 'module', entry: source, targets: [{ kind: 'module', entry: source }] },
			scenarios: [],
			budgets: { size: 'frozen', complexity: 'frozen', performance: [] }
		} satisfies ComponentManifest;
		const [bytes, lines, complexity] = unitMeasurements(manifest, files, tree.revision);
		expect(bytes.value, 'tracked C source bytes').toBe(Buffer.byteLength(code));
		expect(lines.value).toBe(2);
		expect(complexity).toMatchObject({
			value: null,
			unavailable: 'Decision points are not counted in C: counter.C.'
		});
		for (const path of [unsupported, binary]) {
			expect(files.get(path)).toMatchObject({ read: false, bytes: 0, lines: 0 });
		}
	});
}

export function bindingFile() {
	return ts.createSourceFile(
		'bindings.ts',
		"import Grid from './EvidenceGrid.svelte';\nimport { EvidenceRow as Row } from '../reports/types';\nexport { Props } from './props';\n",
		ts.ScriptTarget.Latest,
		true
	);
}

export function bindingCase(file: ts.SourceFile, name: string) {
	return { name: `resolves ${name}`, input: { name }, output: importedBinding(file, name) ?? null };
}

export const literalKey = (name: string) =>
	ts.factory.createLiteralTypeNode(ts.factory.createStringLiteral(name));

export const PROPS = [
	{ name: 'rows', type: 'EvidenceRow[]', required: true },
	{ name: 'density', type: "'comfortable' | 'compact'", required: false }
];
