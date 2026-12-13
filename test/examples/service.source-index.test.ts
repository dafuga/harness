import type tsModule from 'typescript';
import { test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { ComponentPropsResolver } from '../../src/services/development-tooling/source-index-service/ComponentPropsResolver';
import { SourceIndexService } from '../../src/services/development-tooling/source-index-service/SourceIndexService';
import {
	importedBinding,
	selectedProps
} from '../../src/services/development-tooling/source-index-service/componentTypeBindings';
import { scanStorage } from '../../src/services/development-tooling/source-index-service/scanStorage';
import { sourceExecution } from '../../src/services/development-tooling/source-index-service/sourceExecution';
import type { SourceFile, SourceTree } from '../../src/core/development-tooling/sourceTypes';
import {
	assertExportParsing,
	propsOf,
	GRID_PATH,
	meta,
	fakeTree,
	units,
	bindingFile,
	PROPS,
	literalKey,
	bindingCase,
	EXECUTION_CASES,
	errorName
} from './service.source-index.fixtures';

vi.mock('typescript', async (load) => {
	const { default: ts } = await load<{ default: typeof tsModule }>();
	return { default: { ...ts, createSourceFile: vi.fn(ts.createSourceFile) } };
});

const GRID = `<script lang="ts">
	let { rows, density = 'compact', onSelect }: { rows: EvidenceRow[]; density?: 'comfortable' | 'compact'; onSelect?: (row: EvidenceRow) => void } = $props();
</script>
`;

const REPORT = `export class Report {
	static definition = {
		table: 'reports',
		fields: {
			id: { type: 'string' },
			title: { type: 'string', required: true }
		}
	};
}
`;

test('Resolves owner-prefixed props from a $props destructuring', async () => {
	const inputs = await propsOf(GRID, GRID_PATH);
	const empty = await propsOf('export const rowLimit = 50;\n', 'src/lib/reports/limit.ts');
	expect(inputs.map((item) => item.name)).toEqual([
		'EvidenceGrid.rows',
		'EvidenceGrid.density',
		'EvidenceGrid.onSelect'
	]);
	expect(inputs[0].required).toBe(true);
	expect(empty).toEqual([]);
	recordExampleCases(meta('resolves-owner-prefixed-props-from-a-props-destructuring', 'inputs'), [
		{
			name: 'svelte $props destructuring yields owner-prefixed fields',
			input: { path: GRID_PATH, owner: 'EvidenceGrid' },
			output: inputs
		},
		{
			name: 'file without a $props call yields no fields',
			input: { path: 'src/lib/reports/limit.ts', owner: 'EvidenceGrid' },
			output: empty
		}
	]);
});

test('Indexes readable files and omits ignored ones', async () => {
	const files = {
		'src/lib/reports/evidence.ts': 'export interface EvidenceRow {\n\tid: string;\n}\n',
		[GRID_PATH]: GRID,
		'docs/readme.md': '# Notes\n'
	};
	const index = await new SourceIndexService().index(fakeTree(files, 'rev-7'), units);
	const paths = [...index.files.keys()].sort();
	expect(index.revision).toBe('rev-7');
	expect(paths).toEqual([GRID_PATH, 'src/lib/reports/evidence.ts']);
	expect(index.files.has('docs/readme.md')).toBe(false);
	await assertExportParsing(new SourceIndexService());
	const broken: SourceTree = {
		revision: 'rev-bad',
		list: async () => [{ path: 'src/lib/broken.ts', hash: 'h' }],
		read: async () => {
			throw new Error('read failed');
		}
	};
	await expect(new SourceIndexService().index(broken, units)).rejects.toThrow('read failed');
	recordExampleCases(meta('indexes-readable-files-and-omits-ignored-ones', 'index'), [
		{
			name: 'a rejected read rejects index with no partial index',
			input: { revision: 'rev-bad', path: 'src/lib/broken.ts' },
			error: 'read failed'
		},
		{
			name: 'readable non-ignored files are indexed at the snapshot revision',
			input: { revision: 'rev-7', entries: Object.keys(files) },
			output: { revision: index.revision, paths }
		},
		{
			name: 'markdown matched by the ignored pattern is absent',
			input: { path: 'docs/readme.md' },
			output: { indexed: index.files.has('docs/readme.md') }
		}
	]);
});

test('Resolves import bindings and selects props', () => {
	const file = bindingFile();
	expect(importedBinding(file, 'Grid')).toEqual({
		name: 'default',
		specifier: './EvidenceGrid.svelte'
	});
	expect(importedBinding(file, 'Row')).toEqual({
		name: 'EvidenceRow',
		specifier: '../reports/types'
	});
	expect(importedBinding(file, 'Props')).toEqual({ name: 'Props', specifier: './props' });
	expect(importedBinding(file, 'Missing')).toBeUndefined();
	const pick = selectedProps(PROPS, 'Pick', literalKey('rows'));
	const omit = selectedProps(PROPS, 'Omit', literalKey('rows'));
	const required = selectedProps(PROPS, 'Required', undefined);
	expect(pick.map((item) => item.name)).toEqual(['rows']);
	expect(omit.map((item) => item.name)).toEqual(['density']);
	expect(required.every((item) => item.required)).toBe(true);
	expect(PROPS[1].required).toBe(false);
	recordExampleCases(meta('resolves-import-bindings-and-selects-props', 'importedBinding'), [
		bindingCase(file, 'Grid'),
		bindingCase(file, 'Row'),
		bindingCase(file, 'Props'),
		bindingCase(file, 'Missing'),
		{
			name: 'Pick keeps the named prop',
			input: { operator: 'Pick', keys: ['rows'] },
			output: pick
		},
		{
			name: 'Omit drops the named prop',
			input: { operator: 'Omit', keys: ['rows'] },
			output: omit
		},
		{
			name: 'Required marks every prop required',
			input: { operator: 'Required' },
			output: required
		}
	]);
});

test('Reads storage records and classifies execution', () => {
	const [record] = scanStorage(REPORT);
	expect(record.name).toBe('Report');
	expect(record.table).toBe('reports');
	expect(record.primaryKey).toBe('id');
	expect(record.fields.map((field) => field.name)).toEqual(['id', 'title']);
	const none = scanStorage('export class Empty {}\n');
	expect(none).toEqual([]);
	const executions = EXECUTION_CASES.map(([name, code, language, path, expected]) => {
		const output = sourceExecution(code, language, path);
		expect(output).toBe(expected);
		return { name: `sourceExecution: ${name}`, input: { code, language, path }, output };
	});
	recordExampleCases(meta('reads-storage-records-and-classifies-execution', 'scanStorage'), [
		{
			name: 'exported class with a static definition yields a storage record',
			input: { code: REPORT },
			output: {
				name: record.name,
				table: record.table,
				primaryKey: record.primaryKey,
				fields: record.fields.map((field) => field.name)
			}
		},
		{
			name: 'exported class without a static definition yields no records',
			input: { code: 'export class Empty {}\n' },
			output: none
		},
		...executions
	]);
});

test('Throws Source read or parse failure when read rejects', async () => {
	await expect(
		new ComponentPropsResolver(fakeTree({}), new Map<string, SourceFile>()).inputs(
			GRID_PATH,
			'EvidenceGrid'
		)
	).rejects.toThrow('unreadable');
	recordExampleCases(meta('throws-source-read-or-parse-failure-when-read-rejects', 'inputs'), [
		{
			name: 'a rejected snapshot read rejects the call',
			input: { path: GRID_PATH, owner: 'EvidenceGrid' },
			error: `unreadable: ${GRID_PATH}`
		}
	]);
});

test('Throws Source syntax access failure when text is undefined', () => {
	const name = errorName(() =>
		sourceExecution(undefined as unknown as string, 'ts', 'src/lib/x.ts')
	);
	expect(name).not.toBe('none');
	recordExampleCases(
		meta('throws-source-syntax-access-failure-when-text-is-undefined', 'sourceExecution'),
		[
			{
				name: 'undefined source text throws from the parser',
				input: { code: 'undefined', language: 'ts', path: 'src/lib/x.ts' },
				error: name
			}
		]
	);
});
