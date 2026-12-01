// @harness-uid u_h2cj5iwl23
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Every row field that holds a contract check as data. This is the only list of them: the row
 * schema, the prompts and the reply check all read it. The shared tester owns what goes inside
 * each field and documents it in its README; nothing here knows a format.
 */
export const rowDataFields = ['fixture', 'ssr', 'typeCheck', 'invoke'] as const;
export type RowDataField = (typeof rowDataFields)[number];

/** The data field the row schema has always carried: a row without data keeps it as null. */
export const nullWhenEmpty = 'fixture' satisfies RowDataField;

/** Where the formats are read from when HARNESS_ROW_DATA_FORMATS names no other file. */
export const defaultFormatsPath = 'scripts/contract-tester/README.md';

export interface RowDataFormats {
	path: string;
	/** The README sections that describe a data field, as they are written. */
	text: string;
	documented: RowDataField[];
	/** Fields the README says nothing about: the model has no format to write them in. */
	undocumented: RowDataField[];
}

export function isRowDataField(name: string): name is RowDataField {
	return (rowDataFields as readonly string[]).includes(name);
}

/** A field is documented where its name is written as code or as a JSON key. */
function mentions(text: string, field: string): boolean {
	return text.includes('`' + field + '`') || text.includes('"' + field + '"');
}

/**
 * The second-level sections of the README that mention a data field. A README with no such
 * section is passed on whole, so a differently organised document still reaches the model.
 */
export function formatSections(readme: string): string {
	const sections = readme
		.split(/^(?=## )/m)
		.filter((section) => rowDataFields.some((field) => mentions(section, field)));
	return (sections.length ? sections.join('\n') : readme).trim();
}

/** Read the tester's format documentation once per run. A missing file stops the run before any call. */
export function readRowDataFormats(
	cwd: string,
	path: string = process.env.HARNESS_ROW_DATA_FORMATS ?? defaultFormatsPath
): RowDataFormats {
	const file = resolve(cwd, path);
	if (!existsSync(file))
		throw new Error(
			'No row data formats at ' + file + ' (HARNESS_ROW_DATA_FORMATS names another file).'
		);
	const text = formatSections(readFileSync(file, 'utf8'));
	if (!text) throw new Error('The row data formats file is empty: ' + file);
	return {
		path: file,
		text,
		documented: rowDataFields.filter((field) => mentions(text, field)),
		undocumented: rowDataFields.filter((field) => !mentions(text, field))
	};
}
