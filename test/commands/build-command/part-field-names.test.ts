import { describe, expect, test } from 'vitest';
import { withLooks } from '../../../src/commands/development-tooling/build-command/buildPartLooks';
import { rowsList } from '../../../src/commands/development-tooling/build-command/buildPartFacts';
import { buildPartRows } from '../../../src/commands/development-tooling/build-command/buildPartRows';
import type { ContractRow } from '../../../src/commands/development-tooling/build-command/buildPartRows.types';
import { styleBrief } from '../../../src/commands/development-tooling/build-command/buildStyleBrief';
import { elementText } from '../../../src/commands/development-tooling/build-command/designCropCandidates';
import type { ElementLook } from '../../../src/commands/development-tooling/build-command/part-tester/partLook.types';
import { noTextFailures } from '../../../src/commands/development-tooling/build-command/part-tester/partOwnText';
import { outsideColour } from '../../../src/commands/development-tooling/build-command/part-tester/pictureFrame';
import { dab, flat, tones } from './partPictureDraw';

const rect = { x: 280, y: 96, width: 320, height: 36 };
const joined = 'Search items by ID or title Search by ID or title';
const [name, placeholder] = ['Search items by ID or title', 'Search by ID or title'];
const element = { parent: 'e61', tag: 'input', role: '', text: '', rect };
const wrap = { id: 'e61', parent: '-', tag: 'div', role: '', label: '', text: '', rect };
const plan = (field: { label: string; placeholder?: string }) => {
	const part = { name: 'Search input', description: 'Search', usedBy: [], image: null };
	const visual = [{ name: 'Search input', elementIds: ['e61'] }];
	const elements = [wrap, { ...element, id: 'e62', ...field }];
	return { main: [], shared: [part], data: [], visual, elements };
};
const look = { struck: false, border: 'solid', surface: false } as ElementLook;
const rowOf = (input: ReturnType<typeof plan>, field?: ElementLook['field']) => {
	const looks = new Map([['e62', { ...look, ...(field ? { field } : {}) }]]);
	return withLooks(buildPartRows(input), input, looks).parts[0].rows[0];
};

describe('the row of a field that has a name and a placeholder', () => {
	test('a plan that keeps them apart gives the name as the value and the placeholder beside it', () => {
		// TrackerInboxPage e62: aria-label and placeholder were joined into one name no build meets.
		const [part] = buildPartRows(plan({ label: name, placeholder })).parts;
		expect(part.rows).toMatchObject([
			{ kind: 'control', role: 'textbox', value: name, placeholder }
		]);
	});

	test('a plan that joined them is corrected from the approved artboard as it is read again', () => {
		expect(rowOf(plan({ label: joined }), { name, placeholder })).toMatchObject({
			...{ id: 'e62', value: name, placeholder }
		});
	});

	test('a field the artboard draws focused says so on its row; one not read stays as planned', () => {
		const focused = rowOf(plan({ label: placeholder }), {
			name: placeholder,
			placeholder,
			focused: true
		});
		expect(focused).toMatchObject({ value: placeholder, placeholder, look: { focused: true } });
		const unread = rowOf(plan({ label: joined }));
		expect(unread).toMatchObject({ value: joined });
		expect(unread.placeholder).toBeUndefined();
		expect(unread.look?.focused).toBeUndefined();
	});
});

describe('a field judged on its name and its placeholder', () => {
	const row: ContractRow = { id: 'e62', kind: 'control', role: 'textbox', value: name, box: rect };
	const part = (field: ContractRow) => ({ part: 'Search input', box: rect, rows: [field] });
	const sight = (texts: string[]) => ({
		rows: [{ ok: true, seen: 'found', edges: null, count: 1 }],
		...{ values: [], built: null, texts }
	});
	const said = (field: ContractRow, texts: string[]) =>
		noTextFailures(part(field), sight(texts), '1440x900').map((failure) => failure.seen);

	test('the placeholder the design shows belongs to the field, another one does not', () => {
		expect(said({ ...row, placeholder }, [placeholder])).toEqual([]);
		expect(said({ ...row, placeholder }, ['Find'])).toEqual(['its own text "Find"']);
		expect(said(row, [placeholder])).toEqual([`its own text "${placeholder}"`]);
	});

	test('the worker reads both, and that the field is drawn focused', () => {
		const focused = { ...row, placeholder, look: { focused: true as const } };
		expect(rowsList(part(focused))).toContain(
			`- e62 textbox "${name}", placeholder "${placeholder}"`
		);
		expect(rowsList(part(row))).toMatch(new RegExp(`- e62 textbox "${name}"$`));
		expect(styleBrief(part(focused)).join('\n')).toContain(
			`The design draws textbox "${name}" (e62) with the focus in it: what it shows only while focused (a ring, another border) belongs under :focus, and the tester focuses the field before it reads and pictures it.`
		);
		expect(styleBrief(part(row))).toEqual([]);
	});

	test('the plan model reads the placeholder beside the name', () => {
		const item = {
			...element,
			id: 'e62',
			label: name,
			size: '320x40',
			painted: true,
			trimmed: false
		};
		const table = elementText([
			{ ...item, placeholder },
			{ ...item, id: 'e63' }
		]);
		expect(table).toContain(`|${name} (placeholder: ${placeholder})||320x40`);
		expect(table).toContain(`e63|e61|input||${name}||320x40`);
	});
});

describe('the colour a design crop shows around a part with a ring', () => {
	const [ground, halo, fill] = [
		tones.page,
		[222, 218, 209] as [number, number, number],
		tones.white
	];
	const box = { x: 4, y: 4, width: 40, height: 20 };
	/** A crop with 4px of room: 1px of the page, then a 3px ring, then the part. */
	const crop = () => {
		const picture = flat(48, 28, ground);
		dab(picture, halo, (x, y) => x >= 1 && y >= 1 && x < 47 && y < 27);
		dab(picture, fill, (x, y) => x >= 4 && y >= 4 && x < 44 && y < 24);
		return { ...picture, box };
	};

	test('is the page beyond the ring, not the ring: a built part is pictured on the page', () => {
		// Before: the ring was taken for the page and painted around every built picture.
		expect(outsideColour(crop())).toEqual(halo);
		expect(outsideColour(crop(), 3)).toEqual(ground);
	});

	test('a ring that fills the room leaves the colour as it was read before', () => {
		expect(outsideColour(crop(), 4)).toEqual(halo);
	});
});
