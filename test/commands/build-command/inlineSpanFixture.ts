import type {
	DesignBox,
	DesignElement
} from '../../../src/commands/development-tooling/build-command/designElement.types';
import type {
	DesignSeen,
	DesignSight
} from '../../../src/commands/development-tooling/build-command/part-tester/designSight.types';

type Row = [id: string, parent: string, tag: string, text: string, ...box: number[]];

const box = ([x, y, width, height]: number[]): DesignBox => ({ x, y, width, height });

/** Design tree rows as `elements.json` holds them: an element, or a loose run of its own text. */
export const tree = (rows: Row[]): DesignElement[] =>
	rows.map(([id, parent, tag, text, ...rect]) => ({
		...{ id, parent, tag, text, role: '', label: '' },
		rect: box(rect)
	}));

/**
 * The body and the footer of the approved HubConfirmAnswerDialog, as plan run-SVGmqz measured
 * them. The design writes the question as
 * `<p>This is a <span>{decision kind}</span> decision. Answer <span>{option label}</span>?</p>`:
 * the tree lists the paragraph's own text without its spans, then its three runs, then the spans.
 */
export const confirmAnswerTree = tree([
	['e197', '-', 'div', '', 481, 423, 478, 108],
	['e198', 'e197', 'p', 'This is a decision. Answer ?', 505, 435, 430, 22],
	['t7', 'e198', 'text', 'This is a', 505, 437, 57, 18],
	['t8', 'e198', 'text', 'decision. Answer', 662, 437, 118, 18],
	['t9', 'e198', 'text', '?', 869, 437, 8, 18],
	['e199', 'e198', 'span', '{decision kind}', 561, 437, 101, 18],
	['e200', 'e198', 'span', '{option label}', 779, 437, 91, 18],
	['e201', 'e197', 'div', '', 505, 468, 430, 43],
	['e202', 'e201', 'svg', '', 518, 481, 14, 15],
	['e206', 'e201', 'span', '{option effect}', 505, 468, 430, 43],
	['e207', '-', 'div', '', 481, 530, 478, 63],
	['e208', 'e207', 'button', 'Cancel', 713, 545, 79, 34],
	['e209', 'e207', 'button', 'Confirm answer', 801, 545, 134, 34]
]);

export const question = 'This is a {decision kind} decision. Answer {option label}?';

const part = (name: string, usedBy: string[]) => ({ name, description: name, usedBy });

/** The page and its two sections, cropped at the dialog's body and at its footer. */
export const confirmAnswerPlan = {
	main: [
		part('HubConfirmAnswerDialog', []),
		part('Decision summary', ['HubConfirmAnswerDialog']),
		part('Dialog actions', ['HubConfirmAnswerDialog'])
	],
	shared: [],
	data: [],
	visual: [
		{ name: 'HubConfirmAnswerDialog', elementIds: [] },
		{ name: 'Decision summary', elementIds: ['e197'] },
		{ name: 'Dialog actions', elementIds: ['e207'] }
	],
	elements: confirmAnswerTree
};

const seen = ([text, x, y, width, height, role]: [
	...[text: string, x: number, y: number],
	...[width: number, height: number, role?: string]
]): DesignSeen => ({
	...(role ? { role } : {}),
	...{ text, edges: [x, y, x + width, y + height] }
});

const controls: Parameters<typeof seen>[0][] = [
	['Confirm answer', 16, 240, 358, 48, 'button'],
	['Cancel', 16, 296, 358, 48, 'button']
];

/** A phone artboard that shows the given texts over the dialog's two buttons, at 390x600. */
export const phoneOf = (texts: Parameters<typeof seen>[0][]) => ({
	...{ width: 390, height: 600 },
	sight: {
		texts: [...texts, ...controls.map((row) => row.slice(0, 5) as (typeof texts)[number])].map(
			seen
		),
		controls: controls.map(seen)
	} satisfies DesignSight
});

/**
 * The approved phone artboard: it writes the same question in one text, over two lines:
 * `<p>This is a {decision kind} decision. Answer {option label}?</p>`.
 */
export const plainPhone = phoneOf([
	['Confirm answer', 50, 44, 150, 26],
	[question, 32, 105, 326, 44],
	['{option effect}', 70, 169, 98, 18]
]);

/** The same phone artboard had it kept the desktop's spans: a text node for each piece. */
export const spannedPhone = phoneOf([
	['Confirm answer', 50, 44, 150, 26],
	['This is a', 32, 105, 60, 22],
	['{decision kind}', 92, 105, 104, 22],
	['decision. Answer', 196, 105, 120, 22],
	['{option label}', 32, 127, 94, 22],
	['?', 126, 127, 8, 22],
	['{option effect}', 70, 169, 98, 18]
]);
