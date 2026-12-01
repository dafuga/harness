// @harness-uid u_h2cj5iwl23
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { nullWhenEmpty, rowDataFields, type RowDataField } from './rowDataFormats';
import { dependencySources } from './stepContext';

/** One contract check as the task document stores it. This stage reads and writes only its data. */
export type DataRow = { caseId?: string; [field: string]: unknown };
export interface TaskDoc {
	module: string;
	instructions: string;
	wantedContract?: unknown;
	[field: string]: unknown;
}
export interface LoadedDoc {
	/** The file name inside the tasks directory. */
	name: string;
	doc: TaskDoc;
}
export interface Details {
	exampleTests: DataRow[];
	[field: string]: unknown;
}
/** The data for one row: which field it goes in and what the field holds. */
export interface Candidate {
	field: RowDataField;
	data: unknown;
}
type SourceFile = { name: string; text: string };

/** Every task document of a tasks directory, by the unit it is for. */
export function loadTaskDocs(directory: string): Map<string, LoadedDoc> {
	const docs = new Map<string, LoadedDoc>();
	for (const name of readdirSync(directory).sort()) {
		if (!name.endsWith('.json')) continue;
		const doc = JSON.parse(readFileSync(join(directory, name), 'utf8')) as TaskDoc;
		if (typeof doc.module === 'string' && typeof doc.instructions === 'string')
			docs.set(doc.module, { name, doc });
	}
	return docs;
}

/** The contract details are the JSON after the first line of the instructions. */
export function readDetails(doc: TaskDoc): Details {
	const details = JSON.parse(doc.instructions.slice(doc.instructions.indexOf('\n') + 1)) as Details;
	if (!Array.isArray(details.exampleTests))
		throw new Error('The task for ' + doc.module + ' lists no contract checks.');
	return details;
}

/** The same task document with these rows in place of its own. Nothing else changes. */
export function withRows(doc: TaskDoc, rows: DataRow[]): TaskDoc {
	const cut = doc.instructions.indexOf('\n') + 1;
	const details = { ...readDetails(doc), exampleTests: rows };
	return { ...doc, instructions: doc.instructions.slice(0, cut) + JSON.stringify(details) };
}

export function writeDoc(directory: string, name: string, doc: TaskDoc): void {
	mkdirSync(directory, { recursive: true, mode: 0o700 });
	writeFileSync(join(directory, name), JSON.stringify(doc, null, 1));
}

/** The data a row carries now, if any. */
export function ownData(row: DataRow): Candidate | undefined {
	const field = rowDataFields.find((name) => row[name] !== undefined && row[name] !== null);
	return field ? { field, data: row[field] } : undefined;
}

/**
 * A copy of the row that carries exactly this data, or none. The tester treats a present field as
 * data even when it is null, so an emptied field is removed; only the field the row schema has
 * always had stays as null.
 */
export function putData(row: DataRow, candidate?: Candidate): DataRow {
	const next: DataRow = { ...row };
	for (const field of rowDataFields) {
		if (field === nullWhenEmpty && field in next) next[field] = null;
		else delete next[field];
	}
	if (candidate) next[candidate.field] = candidate.data;
	return next;
}

export interface UnitSources {
	/** The exact paths the unit owns, as its registry entry lists them. */
	owned: string[];
	sources: SourceFile[];
	dependencies: SourceFile[];
}

/** The unit's existing code and the files it imports: what the model reads to write the data. */
export function unitSources(cwd: string, unit: string): UnitSources {
	const file = resolve(cwd, 'specification/units', unit + '.json');
	if (!existsSync(file)) throw new Error('No registry entry for ' + unit + '.');
	const entry = JSON.parse(readFileSync(file, 'utf8')) as { owns?: { source?: unknown } };
	const listed = Array.isArray(entry.owns?.source) ? entry.owns.source : [];
	const owned = listed.filter((name): name is string => typeof name === 'string');
	const sources = owned
		.filter((name) => /\.(svelte|[cm]?[jt]sx?)$/.test(name) && existsSync(resolve(cwd, name)))
		.map((name) => ({
			name,
			text: readFileSync(resolve(cwd, name), 'utf8').slice(0, 24_000)
		}));
	if (!sources.length) throw new Error('No existing source file for ' + unit + '.');
	return { owned, sources, dependencies: dependencySources(cwd, sources) };
}
