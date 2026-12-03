import { expect, test } from 'vitest';
import {
	sharedCropFault,
	sharedPickFault
} from '../src/commands/development-tooling/build-command/sharedPartCrop';
import type { Elements } from '../src/commands/development-tooling/build-command/designCropCandidates.types';

const board = { width: 1440, height: 960 };

const elements: Elements = [
	{
		id: 'e1',
		parent: '-',
		tag: 'div',
		role: 'dialog',
		label: '',
		text: '',
		size: '1040x800',
		rect: { x: 199, y: 79, width: 1042, height: 802 },
		painted: true,
		trimmed: false
	},
	{
		id: 'e2',
		parent: 'e1',
		tag: 'div',
		role: '',
		label: '',
		text: '',
		size: '1040x800',
		rect: { x: 199, y: 79, width: 1042, height: 802 },
		painted: true,
		trimmed: false
	},
	{
		id: 'e3',
		parent: '-',
		tag: 'dialog',
		role: '',
		label: '',
		text: '',
		size: '960x760',
		rect: { x: 240, y: 100, width: 960, height: 760 },
		painted: true,
		trimmed: false
	}
];

test('sharedPickFault and sharedCropFault allow a single wide dialog surface element over half the artboard', () => {
	expect(
		sharedPickFault(elements, { name: 'Dialog surface', ids: ['e1'], separate: false }, board)
	).toBeUndefined();
	expect(
		sharedCropFault(
			{ name: 'Dialog surface', ids: ['e1'], separate: false, ...elements[0].rect },
			board,
			elements
		)
	).toBeUndefined();
	expect(
		sharedPickFault(elements, { name: 'Modal shell', ids: ['e3'], separate: false }, board)
	).toBeUndefined();
});

test('sharedPickFault still refuses an oversized non-dialog shared part', () => {
	expect(
		sharedPickFault(elements, { name: 'Status badge', ids: ['e2'], separate: false }, board)
	).toMatch(/Status badge covers 60% of the artboard/);
});
