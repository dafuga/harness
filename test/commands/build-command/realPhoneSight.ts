import type {
	DesignSeen,
	DesignSight
} from '../../../src/commands/development-tooling/build-command/part-tester/designSight.types';

const seen = ([text, x, y, width, height, role]: [
	...[text: string, x: number, y: number],
	...[width: number, height: number, role?: string]
]): DesignSeen => ({
	...(role ? { role } : {}),
	...{ text, edges: [x, y, x + width, y + height] }
});

const texts: Parameters<typeof seen>[0][] = [
	['Groceries', 56, 21, 75, 17],
	['5 of 12 done', 304, 74, 70, 14],
	['Sat 5 Dec, 10:00', 24, 114, 84, 12],
	['On Home', 150, 114, 49, 12],
	['Tracking', 321, 114, 49, 14],
	['Oat milk', 56, 170, 51, 16],
	['Family added · 18:36', 56, 191, 113, 14],
	['New', 307, 180, 23, 12],
	['Done', 16, 599, 33, 15],
	['5', 57, 600, 6, 14],
	['Clear done', 312, 600, 62, 14],
	['Bread', 56, 656, 37, 16],
	['Add an item', 29, 780, 75, 16],
	['Add', 332, 779, 27, 16]
];

const controls: typeof texts = [
	['Back to Lists', 4, 8, 44, 44, 'button'],
	['Tracking', 317, 99, 57, 44, 'button'],
	['Oat milk', 8, 165, 44, 44, 'checkbox'],
	['Drag to reorder', 342, 165, 40, 44, 'button'],
	['Clear done', 308, 586, 70, 44, 'button'],
	['Bread', 8, 642, 44, 44, 'checkbox'],
	['Add an item', 16, 766, 293, 44, 'textbox'],
	['Add', 317, 766, 57, 44, 'button']
];

/**
 * What the approved phone artboard of the real HubListDetailPage shows, as run 122 read it,
 * shortened to one item of each kind: the boxes are the artboard's own at 390x844.
 */
export const realPhoneSight: DesignSight = { texts: texts.map(seen), controls: controls.map(seen) };
