import { describe, expect, test } from 'vitest';
import { buildPartRows } from '../../../src/commands/development-tooling/build-command/buildPartRows';
import type {
	ContractRow,
	PartRows
} from '../../../src/commands/development-tooling/build-command/buildPartRows.types';
import {
	phoneRows,
	withPhone
} from '../../../src/commands/development-tooling/build-command/designPhone';
import { phoneFailures } from '../../../src/commands/development-tooling/build-command/part-tester/partPhone';
import { confirmAnswerPlan, phoneOf, plainPhone } from './inlineSpanFixture';

const page = 'HubConfirmAnswerDialog';
const footer = 'Dialog actions';
const sections = confirmAnswerPlan.main.slice(1);
const fixed = buildPartRows(confirmAnswerPlan);
const said = (rows: ContractRow[]) =>
	rows.map(({ id, kind, value, times }) => `${id} ${kind} ${value}${times ? ` x${times}` : ''}`);
const phoned = (phone: typeof plainPhone) => {
	const rows = withPhone(fixed, [page], phone, sections);
	return (part: string) => rows.parts.find((row) => row.part === part)!.phone!;
};

/**
 * Batch 9, item dbqq2p: the phone artboard of HubConfirmAnswerDialog writes "Confirm answer" as
 * the dialog's title (p1) and on its Confirm button (p4). The footer was told to show the text
 * twice, at the title's place, so the worker drew a second title in the footer.
 */
describe('a title and a button of one name on the phone artboard (run-SVGmqz)', () => {
	test('the button label is the row of its button, not a second showing of the title', () => {
		expect(said(phoneRows(plainPhone.sight))).toEqual([
			...['p1 text Confirm answer', `p2 text ${plainPhone.sight.texts[1].text}`],
			...['p3 text {option effect}', 'p4 text Confirm answer', 'p5 text Cancel'],
			...['p4 control Confirm answer', 'p5 control Cancel']
		]);
	});

	test('the footer owns its two buttons with their labels: the title is not its row', () => {
		const facts = phoned(plainPhone);
		expect(said(facts(footer).rows)).toEqual([
			...['p4 text Confirm answer', 'p5 text Cancel'],
			...['p4 control Confirm answer', 'p5 control Cancel']
		]);
		expect(facts(footer).rows[0].box).toEqual({ x: 16, y: 240, width: 358, height: 48 });
		expect(facts(footer).absent).toEqual([]);
		expect(facts(page).shares).toContainEqual({ part: footer, rows: ['p4', 'p5'] });
	});

	test('no section owns the title: only the page is judged on it', () => {
		const shares = phoned(plainPhone)(page).shares ?? [];
		expect(shares.flatMap((share) => share.rows)).not.toContain('p1');
	});

	test('a phone artboard without the title leaves the footer its button label, as before', () => {
		const facts = phoned(phoneOf([['{option effect}', 70, 169, 98, 18]]));
		expect(said(facts(footer).rows)).toEqual([
			...['p2 text Confirm answer', 'p3 text Cancel'],
			...['p2 control Confirm answer', 'p3 control Cancel']
		]);
	});
});

/**
 * CatalogPage (run-YBKmyv): a field label beside its control. The phone names the control by the
 * label; the desktop control is named by the value it shows. The label has always claimed both.
 */
describe('a loose label beside a control of the same name', () => {
	const at = (x: number, y: number) => ({ x, y, width: 100, height: 20 });
	const part: PartRows = {
		part: 'Filter select group',
		rows: [
			{ id: 'e1', kind: 'text', value: 'Verification', box: at(0, 0) },
			{ id: 'e2', kind: 'text', value: 'All verification', box: at(0, 30) },
			{ id: 'e2', kind: 'control', role: 'combobox', value: 'All verification', box: at(0, 30) }
		]
	};
	const plan = { name: part.part, description: part.part, usedBy: ['CatalogPage'] };
	const phone = phoneOf([]);
	const seen = (text: string, y: number, role?: string) => ({
		...(role ? { role } : {}),
		...{ text, edges: [16, y, 116, y + 20] as [number, number, number, number] }
	});
	const sight = {
		texts: [seen('Verification', 10), seen('All verification', 40)],
		controls: [seen('Verification', 40, 'combobox')]
	};

	test('the section keeps the control the phone names by its label', () => {
		const rows = withPhone({ parts: [part], page: [] }, [], { ...phone, sight }, [plan]);
		expect(said(rows.parts[0].phone!.rows)).toEqual([
			...['p1 text Verification', 'p2 text All verification'],
			'p3 control Verification'
		]);
	});
});

describe('texts shown more than once on a phone artboard', () => {
	const seen = (text: string, y: number, role?: string) => ({
		...(role ? { role } : {}),
		...{ text, edges: [16, y, 116, y + 20] as [number, number, number, number] }
	});

	test('a loose text drawn twice is one row shown twice, as before', () => {
		const sight = { texts: [seen('New', 10), seen('New', 40)], controls: [] };
		expect(said(phoneRows(sight))).toEqual(['p1 text New x2']);
	});

	test('two buttons of one name are one label row shown twice and one control, as before', () => {
		const texts = [seen('Delete', 10), seen('Delete', 40)];
		const controls = [seen('Delete', 10, 'button'), seen('Delete', 40, 'button')];
		expect(said(phoneRows({ texts, controls }))).toEqual([
			'p1 text Delete x2',
			'p1 control Delete'
		]);
	});
});

describe('the page at the phone size, with a title and a button of one name', () => {
	const rows = phoneRows(plainPhone.sight);
	const wanted = { part: page, rows: [], phone: { width: 390, height: 600, rows, absent: [] } };
	const view = { width: 390, height: 600 };
	const shown = (times: number) => ({
		...{ values: [], built: null, texts: [] },
		rows: rows.map((row) => ({
			...{ ok: true, seen: 'visible', edges: null },
			count: row.value === 'Confirm answer' && row.kind === 'text' ? times : 1
		}))
	});
	const judged = (times: number) =>
		phoneFailures(wanted, { ...shown(0), rows: [] }, shown(times), view).map(
			({ row, expected, seen: found }) => `${row}: ${expected}; ${found}`
		);

	test('the title and the button label both shown: it passes', () => {
		expect(judged(2)).toEqual([]);
	});

	test('only the button shown: the title is still missed', () => {
		expect(judged(1)).toEqual([
			'p1: "Confirm answer" shown 2 times at the phone size, as the phone design has it; shown once'
		]);
	});
});
