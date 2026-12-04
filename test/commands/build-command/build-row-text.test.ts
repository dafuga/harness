import { describe, expect, test } from 'vitest';
import { buildPartRows } from '../../../src/commands/development-tooling/build-command/buildPartRows';
import { readTexts } from '../../../src/commands/development-tooling/build-command/buildRowText';
import { confirmAnswerPlan, question, tree } from './inlineSpanFixture';

const read = (rows: Parameters<typeof tree>[0]) => readTexts(tree(rows));

describe('a sentence the design writes with values in spans (HubConfirmAnswerDialog, run-SVGmqz)', () => {
	const fixed = buildPartRows(confirmAnswerPlan);
	const rows = (part: string) => fixed.parts.find((row) => row.part === part)!.rows;
	const texts = (part: string) =>
		rows(part)
			.filter((row) => row.kind === 'text')
			.map((row) => row.value);

	test('the row of the paragraph is the question a person reads, never its own text alone', () => {
		// Batch 9, item 4a3pagyq4y: the row was "This is a decision. Answer ?", which no design shows.
		expect(texts('Decision summary')).not.toContain('This is a decision. Answer ?');
		expect(texts('Decision summary')).toEqual([
			...[question, '{decision kind}', '{option label}'],
			'{option effect}'
		]);
	});

	test('it keeps its design element and box, and the runs of its own text between the spans', () => {
		const row = rows('Decision summary')[0];
		expect(row).toMatchObject({ id: 'e198', kind: 'text', value: question });
		expect(row.box).toEqual({ x: 505, y: 435, width: 430, height: 22 });
		expect(row.runs).toEqual(['This is a', 'decision. Answer', '?']);
		// A row of text alone names no runs: its value is all of it.
		expect(rows('Decision summary')[1]).not.toHaveProperty('runs');
	});

	test('the page reads the same question from its section', () => {
		expect(texts('HubConfirmAnswerDialog')).toContain(question);
		expect(texts('HubConfirmAnswerDialog')).not.toContain('This is a decision. Answer ?');
	});
});

describe('what a person reads at an element with elements drawn in its lines', () => {
	test('a value drawn before the text, a chip after it, and both around it', () => {
		const reads = read([
			['e1', '-', 'p', 'of 7 checkpoints complete', 0, 0, 300, 18],
			['t1', 'e1', 'text', 'of 7 checkpoints complete', 12, 0, 170, 18],
			['e2', 'e1', 'b', '0', 0, 0, 9, 18],
			['e3', '-', 'button', 'All', 0, 40, 60, 28],
			['t2', 'e3', 'text', 'All', 8, 46, 18, 16],
			['e4', 'e3', 'span', '5', 32, 44, 20, 20],
			['e5', '-', 'span', 'Family', 0, 80, 116, 37],
			['t3', 'e5', 'text', 'Family', 39, 90, 42, 16],
			['e6', 'e5', 'span', 'FA', 7, 86, 24, 25],
			['e7', 'e5', 'span', '×', 88, 88, 21, 21]
		]);
		expect(reads.get('e1')?.value).toBe('0 of 7 checkpoints complete');
		expect(reads.get('e3')).toEqual({ value: 'All 5', runs: ['All'] });
		// A glyph an element draws after the last word is an icon, not a word of the line.
		expect(reads.get('e5')?.value).toBe('FA Family');
	});

	test('text that wraps around a span, and a span that wraps, keep the order read', () => {
		const reads = read([
			['e1', '-', 'p', 'This is a decision that runs on to a second line. Answer ?', 0, 0, 300, 36],
			['t1', 'e1', 'text', 'This is a', 0, 0, 60, 18],
			['t2', 'e1', 'text', 'decision that runs on to a second line. Answer', 0, 0, 300, 36],
			['t3', 'e1', 'text', '?', 210, 18, 8, 18],
			['e2', 'e1', 'span', '{kind}', 60, 0, 50, 18],
			['e3', 'e1', 'span', '{label}', 150, 18, 60, 18],
			['e4', '-', 'p', 'Answer the before Friday', 0, 60, 300, 36],
			['t4', 'e4', 'text', 'Answer the', 0, 60, 70, 18],
			['t5', 'e4', 'text', 'before Friday', 120, 78, 90, 18],
			['e5', 'e4', 'a', 'option whose long label wraps', 0, 60, 300, 36]
		]);
		expect(reads.get('e1')?.value).toBe(
			'This is a {kind} decision that runs on to a second line. Answer {label}?'
		);
		expect(reads.get('e4')?.value).toBe('Answer the option whose long label wraps before Friday');
	});

	test('an element holds the whole text of the elements in its line, however deep', () => {
		const reads = read([
			['e1', '-', 'p', 'Hello world', 0, 0, 200, 18],
			['t1', 'e1', 'text', 'Hello', 0, 0, 36, 18],
			['t2', 'e1', 'text', 'world', 110, 0, 40, 18],
			['e2', 'e1', 'b', 'big', 40, 0, 66, 18],
			['t3', 'e2', 'text', 'big', 40, 0, 24, 18],
			['e3', 'e2', 'i', 'bad', 68, 0, 38, 18]
		]);
		expect(reads.get('e1')?.value).toBe('Hello big bad world');
		expect(reads.get('e2')?.value).toBe('big bad');
	});

});

describe('what is not put into the line of an element', () => {
	test('an element drawn under the text is not in its line, unless text follows it', () => {
		const reads = read([
			['e1', '-', 'div', 'Title', 0, 0, 200, 40],
			['t1', 'e1', 'text', 'Title', 0, 0, 40, 18],
			['e2', 'e1', 'div', 'A subtitle on its own line', 0, 20, 200, 18],
			['e3', '-', 'div', 'Before after', 0, 60, 200, 60],
			['t2', 'e3', 'text', 'Before', 0, 60, 50, 18],
			['t3', 'e3', 'text', 'after', 0, 100, 40, 18],
			['e4', 'e3', 'div', 'a block between', 0, 80, 200, 18]
		]);
		expect(reads.has('e1')).toBe(false);
		expect(reads.get('e3')?.value).toBe('Before a block between after');
	});

	test('nothing is put together where the tree does not say for sure what is read', () => {
		const long = 'word '.repeat(28).trim();
		expect(long).toHaveLength(139);
		const reads = read([
			// A glyph in an element between two words: an icon or a separator, not known which.
			['e1', '-', 'p', 'Hello world', 0, 0, 200, 18],
			['t1', 'e1', 'text', 'Hello', 0, 0, 36, 18],
			['t2', 'e1', 'text', 'world', 60, 0, 40, 18],
			['e2', 'e1', 'span', '·', 40, 0, 12, 18],
			// A text the plan cut at its 140 characters, with an element after it.
			['e3', '-', 'p', `${long}s`, 0, 40, 900, 18],
			['t3', 'e3', 'text', `${long}s`, 0, 40, 800, 18],
			['e4', 'e3', 'b', 'more', 804, 40, 40, 18],
			// Two pieces in one box: the boxes give no order.
			['e5', '-', 'p', 'One', 0, 80, 100, 18],
			['t4', 'e5', 'text', 'One', 0, 80, 100, 18],
			['e6', 'e5', 'b', 'two', 0, 80, 100, 18],
			// A run of the element's own text the tree does not list.
			['e7', '-', 'p', 'Seen and unseen', 0, 120, 200, 18],
			['t5', 'e7', 'text', 'Seen and', 0, 120, 60, 18],
			['e8', 'e7', 'b', 'bold', 64, 120, 30, 18]
		]);
		expect([...reads.keys()]).toEqual([]);
	});
});

describe('rows of an element with elements drawn in its line', () => {
	const plan = {
		...{ main: [], data: [] },
		shared: [{ name: 'Filter tab', description: 'One tab.', usedBy: [] }],
		visual: [{ name: 'Filter tab', elementIds: ['e3'] }],
		elements: tree([
			['e3', '-', 'button', 'All', 0, 40, 60, 28],
			['t2', 'e3', 'text', 'All', 8, 46, 18, 16],
			['e4', 'e3', 'span', '5', 32, 44, 20, 20]
		])
	};

	test('the text row is the line; the control keeps its own name, and the count its own row', () => {
		const [tab] = buildPartRows(plan).parts;
		expect(tab.rows.map((row) => `${row.id} ${row.role ?? row.kind} ${row.value}`)).toEqual([
			...['e3 text All 5', 'e3 button All'],
			'e4 text 5'
		]);
	});
});
