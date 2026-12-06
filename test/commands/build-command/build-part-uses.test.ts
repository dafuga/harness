import { describe, expect, test } from 'vitest';
import {
	requiredUses,
	unshownNote,
	unshownUses,
	withUnshownUses
} from '../../../src/commands/development-tooling/build-command/buildPartUses';
import { realPlanFiles } from './partTesterFixture';
import { remindersPlanFiles } from './hubRemindersFixture';
import { withLayoutParts } from '../../../src/commands/development-tooling/build-command/buildLayoutPlan';

const { check, elements, run } = realPlanFiles();
const real = { ...run, visual: check.visual, elements: elements as never };

const box = { x: 0, y: 0, width: 10, height: 10 };
const element = (id: string, parent: string, tag: string, role = '') => ({
	...{ id, parent, tag, role },
	...{ label: '', text: '', rect: box }
});
const part = (name: string, ...usedBy: string[]) => ({ name, description: name, usedBy });
/** A card of a heading, a switch row and a footer link; a list beside it holds only a button. */
const tree = [
	element('card', 'page', 'section'),
	element('head', 'card', 'h3'),
	element('row', 'card', 'div'),
	element('toggle', 'row', 'i', 'switch'),
	element('foot', 'card', 'div'),
	element('more', 'foot', 'a'),
	element('list', 'page', 'ul'),
	element('item', 'list', 'li'),
	element('drag', 'item', 'button'),
	element('title', 'list', 'div')
];
const roots = (named: Record<string, string[]>) =>
	Object.entries(named).map(([name, elementIds]) => ({ name, elementIds }));

describe('the "used by" entries of the real HubListDetailPage plan, checked against its design', () => {
	test('only Text action button in To do list is not borne out', () => {
		expect(unshownUses(real)).toEqual([{ part: 'Text action button', user: 'To do list' }]);
	});

	test('the rows of To do list name it; no other part carries the field', () => {
		const fixed = withUnshownUses({ parts: [{ part: 'To do list', rows: [] }], page: [] }, real);
		expect(fixed.parts).toEqual([
			{ part: 'To do list', rows: [], unshown: ['Text action button'] }
		]);
		const other = withUnshownUses({ parts: [{ part: 'Item row', rows: [] }], page: [] }, real);
		expect(other.parts[0]).not.toHaveProperty('unshown');
	});
});

describe('a control the plan says a part is built from', () => {
	const main = [part('Page'), part('Card', 'Page'), part('List', 'Page')];
	const visual = roots({ Card: ['card'], List: ['list'], Row: ['row'], Link: ['more'] });
	const unshown = (shared: ReturnType<typeof part>[], crops = visual) =>
		unshownUses({ main, shared, visual: crops, elements: tree });

	test('is not required where the design draws no control of its role', () => {
		expect(unshown([part('Link', 'Card', 'List')])).toEqual([{ part: 'Link', user: 'List' }]);
	});

	test('stays when another instance is drawn in a part that composes the user', () => {
		const shared = [part('Row', 'Card'), part('Toggle', 'Head row')];
		const crops = roots({ Card: ['card'], 'Head row': ['head'], Toggle: ['toggle'] });
		expect(unshown([...shared, part('Head row', 'Card')], crops)).toEqual([]);
	});

	test('stays when the design draws it between the pieces of the user crop', () => {
		const crops = roots({ Pieces: ['head', 'foot'], Toggle: ['toggle'] });
		expect(unshown([part('Pieces', 'Page'), part('Toggle', 'Pieces')], crops)).toEqual([]);
	});

	test('a part the user only leaves a slot for does not prove it', () => {
		// The design draws Row between the pieces of Pieces, and the page composes both: a slot.
		const shared = [part('Pieces', 'Page'), part('Row', 'Page'), part('Toggle', 'Row', 'Pieces')];
		const crops = roots({ Pieces: ['head', 'foot'], Row: ['row'], Toggle: ['toggle'] });
		expect(unshown(shared, crops)).toEqual([{ part: 'Toggle', user: 'Pieces' }]);
	});
});

describe('what is never disproved', () => {
	const main = [part('Page'), part('Card', 'Page'), part('List', 'Page')];
	const unshown = (shared: ReturnType<typeof part>[], named: Record<string, string[]>) =>
		unshownUses({ main, shared, visual: roots(named), elements: tree });

	test('a part cropped at a heading or a frame: other tags may draw it elsewhere', () => {
		const crops = { Card: ['card'], List: ['list'], Heading: ['head'], Frame: ['card'] };
		expect(unshown([part('Heading', 'Card', 'List'), part('Frame', 'List')], crops)).toEqual([]);
	});

	test('a part or a user cropped at no element, such as the page', () => {
		const crops = { Card: ['card'], List: ['list'], Link: ['more'] };
		expect(unshown([part('Link', 'Page'), part('Uncropped', 'List')], crops)).toEqual([]);
	});
});

describe('what a part is asked for and told', () => {
	test('the required children are the planned ones less the unshown', () => {
		expect(requiredUses(['Pill', 'Badge'], ['Pill'])).toEqual(['Badge']);
		expect(requiredUses(['Pill'])).toEqual(['Pill']);
	});

	test('the note names the children, and is empty without any', () => {
		expect(unshownNote(['Pill', 'Badge'])).toBe(
			'the plan\'s "used by" names this part for Pill, Badge, but the design draws none here: not required'
		);
		expect(unshownNote()).toBe('');
	});
});

describe('HubRemindersPage run-HrIDzp: shared heading inside non-slotted PageHeader', () => {
	test('PageTitleHeading inside Page header is unshown on the page while StatusChip and SectionHeading stay required', () => {
		const { plan, check, elements } = remindersPlanFiles();
		const read = withLayoutParts(plan);
		const found = unshownUses({ ...read, visual: check.visual, elements });
		expect(found).toContainEqual({ part: 'PageTitleHeading', user: 'HubRemindersPage' });
		expect(found.some((entry) => entry.part === 'Page header')).toBe(false);
		expect(found.some((entry) => entry.part === 'Phone tab bar')).toBe(false);
		expect(found.some((entry) => entry.part === 'StatusChip')).toBe(false);
		expect(found.some((entry) => entry.part === 'SectionHeading')).toBe(false);
	});
});
