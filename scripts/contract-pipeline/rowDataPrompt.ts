// @harness-uid u_h2cj5iwl23
import { z } from 'zod';
import { isRowDataField, rowDataFields } from './rowDataFormats';
import { putData, type Candidate, type DataRow, type UnitSources } from './rowDataTasks';

/** The data travels as JSON text: its shape belongs to the tester, so the reply schema stays fixed. */
export const rowDataReply = z.strictObject({
	rows: z
		.array(
			z.strictObject({
				caseId: z.string().min(1).max(150),
				field: z.string().min(1).max(40),
				data: z.string().min(2).max(20_000)
			})
		)
		.max(40)
});

const fieldList = rowDataFields.join(', ');
const rules = [
	'You add machine-checkable data to the checks ("rows") of one module contract. A shared tester is the only judge: it decides a row from the data on the row alone and never reads the row’s free text.',
	`The data fields are: ${fieldList}. A row takes exactly one of them. Their formats are in the tester’s documentation below: write a field only in its documented format, with no key the documentation does not name.`,
	'The existing source below is the truth. Before you write a value, read the branch of the source the row is about. The tester runs your data against this code and the data is kept only when the row is proven.',
	'The data must agree with the row: every expected value in the data comes from the row’s evidence.values, and an expected error from evidence.throws, exactly as written. Never change, add or drop an expected value; the tester rejects data that disagrees with the evidence.',
	'Use only file paths from the owned-files list, copied exactly.',
	'Reply with JSON {"rows": [{"caseId", "field", "data"}]}: caseId copied from the row, field one of the names above, data the JSON text of the field’s value (one string that holds valid JSON). Give one entry per row you were asked for and no entry for any other row. Leave a row out only when no documented format can express it.'
];

const files = (list: { name: string; text: string }[]) =>
	list.map(({ name, text }) => `--- ${name}\n${text}`);

/** Everything about the unit that every call needs, sent once and cached: rules, formats, contract, code. */
export function rowDataSystemPrompt(input: {
	unit: string;
	formats: string;
	contract: unknown;
	details: unknown;
	code: UnitSources;
}): string {
	const { unit, code } = input;
	const contract = { unit, contract: input.contract, details: input.details };
	return [
		...rules,
		'Data field formats (the tester’s documentation):',
		input.formats,
		'Owned files of ' + unit + ':',
		...code.owned,
		'Contract (JSON):',
		JSON.stringify(contract),
		'Existing source:',
		...files(code.sources),
		'Dependencies (read-only):',
		...files(code.dependencies)
	].join('\n');
}

/** The one call per unit: every row that has no data yet. */
export function unitPrompt(unit: string, rows: DataRow[]): string {
	return [
		`Write the data for these ${rows.length} rows of ${unit}. Rows (JSON):`,
		JSON.stringify(rows.map((row) => putData(row)))
	].join('\n');
}

/** One row again, with what was tried and exactly what the tester said about it. */
export function repairPrompt(
	unit: string,
	row: DataRow,
	last: Candidate | undefined,
	reason: string
): string {
	return [
		`Row ${row.caseId ?? ''} of ${unit} is not proven. The row (JSON):`,
		JSON.stringify(putData(row)),
		...(last
			? [`The data tried for it, in the field ${last.field} (JSON):`, JSON.stringify(last.data)]
			: ['It has no data yet.']),
		'The answer to that, from the tester run against the existing source (or from the script that read your reply):',
		reason,
		'Correct the data from that answer and the source. Keep the row’s expected values. Reply with one entry, for this caseId.'
	].join('\n');
}

export interface ReadAnswers {
	candidates: Map<string, Candidate>;
	/** Why an asked row got no usable data from this reply. */
	problems: Map<string, string>;
	/** Reply entries that were dropped, in words for the report. */
	ignored: string[];
	/** Set when the call gave no usable reply at all. */
	failed?: string;
}

/** Keep the entries that name an asked row and a known field and hold JSON; report the rest. */
export function readAnswers(reply: z.infer<typeof rowDataReply>, asked: Set<string>): ReadAnswers {
	const read: ReadAnswers = { candidates: new Map(), problems: new Map(), ignored: [] };
	for (const entry of reply.rows) {
		const result = readEntry(read, asked, entry);
		if (typeof result !== 'string') {
			read.candidates.set(entry.caseId, result);
			read.problems.delete(entry.caseId);
			continue;
		}
		read.ignored.push(result);
		if (asked.has(entry.caseId) && !read.candidates.has(entry.caseId))
			read.problems.set(entry.caseId, result);
	}
	return read;
}

/** The usable data of one reply entry, or why the entry is dropped. */
function readEntry(
	read: ReadAnswers,
	asked: Set<string>,
	entry: z.infer<typeof rowDataReply>['rows'][number]
): Candidate | string {
	const { caseId, field } = entry;
	if (!asked.has(caseId))
		return `The reply named "${caseId}", which is not a row that was asked for.`;
	if (read.candidates.has(caseId))
		return `The reply gave row "${caseId}" more than once; the first entry was kept.`;
	if (!isRowDataField(field))
		return `The reply put row "${caseId}" in "${field}", which is not a data field (${fieldList}).`;
	const data = parseJson(entry.data);
	if (data === undefined || data === null)
		return `The data for row "${caseId}" was not the JSON text of a value.`;
	return { field, data };
}

function parseJson(text: string): unknown {
	try {
		return JSON.parse(text) as unknown;
	} catch {
		return undefined;
	}
}
