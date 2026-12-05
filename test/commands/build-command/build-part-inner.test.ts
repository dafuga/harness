import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { innerBrief } from '../../../src/commands/development-tooling/build-command/buildInnerBrief';
import { withInnerContent } from '../../../src/commands/development-tooling/build-command/buildPartInner';
import { partFacts } from '../../../src/commands/development-tooling/build-command/buildPartFacts';
import type {
	BuildRows,
	PartRows
} from '../../../src/commands/development-tooling/build-command/buildPartRows.types';
import { withTempDir } from '../../support/temporary';
import { asPng, designed, drawFooter, footer, shifted } from './partInnerFixture';
import { drawPart, drawnRoom } from './partPictureDraw';

/** The footer's box on the 1440x900 artboard; its crop was cut four pixels above it. */
const box = { x: 1041, y: 807, width: 399, height: 93 };
const cut = { file: 'main-2.png', x: 1041, y: 803 };
const stated = { box: footer.button, content: { x: 157, y: 35, width: 86, height: 17 } };
const part = (name: string, more: Partial<PartRows> = {}): PartRows => ({
	...{ part: name, rows: [] },
	...more
});

describe('the contract stage states where the content of a painted box sits', () => {
	test('a part whose crop shows one painted box gets the place of the block drawn on it', async () => {
		await withTempDir('build-inner-', async (folder) => {
			const label = drawPart({ size: [120, 40], ink: [20, 12, 60, 14] });
			writeFileSync(join(folder, 'main-2.png'), asPng(drawFooter(designed)));
			writeFileSync(join(folder, 'shared-0.png'), asPng(label));
			const crops = [cut, { file: 'shared-0.png', x: 96, y: 196 }];
			writeFileSync(join(folder, 'run.json'), JSON.stringify({ crops }));
			const plain = { x: 96 + drawnRoom, y: 196 + drawnRoom, width: 120, height: 40 };
			const rows: BuildRows = {
				page: [],
				parts: [
					part('Sign-out footer', { box, picture: 'main-2.png' }),
					part('Plain label', { box: plain, picture: 'shared-0.png' }),
					// The page has no box of its own, and a part without its picture cannot be measured.
					part('Account menu', { region: box, picture: 'main-2.png' }),
					part('Not pictured', { box, unpictured: 'the plan names no design crop for this part' }),
					part('Gone', { box, picture: 'gone.png' })
				]
			};
			const fixed = await withInnerContent(rows, folder);
			expect(fixed.parts[0]).toEqual({ ...rows.parts[0], inner: stated });
			expect(fixed.parts.slice(1)).toEqual(rows.parts.slice(1));
			expect({ ...fixed, parts: [] }).toEqual({ ...rows, parts: [] });
		});
	});

	test('a crop that draws the block elsewhere states that place: the fact is read, never assumed', async () => {
		await withTempDir('build-inner-', async (folder) => {
			writeFileSync(join(folder, 'main-2.png'), asPng(drawFooter(shifted)));
			writeFileSync(join(folder, 'run.json'), JSON.stringify({ crops: [cut] }));
			const rows = { page: [], parts: [part('Footer', { box, picture: 'main-2.png' })] };
			const [fixed] = (await withInnerContent(rows, folder)).parts;
			expect(fixed.inner?.content).toEqual({ x: 42, y: 36, width: 89, height: 18 });
		});
	});
});

describe('what a part is told of that place', () => {
	const told = [
		'Place, measured on the design crop by script and judged by the shared tester on the built picture:',
		'- the painted box 351x44 px at 24,21 of this part holds its text and icons 86x17 px at 157,35 of the part: centred in the box (133px of it left of them, 132px right)',
		'The tester finds the same block in the built picture at the desktop size and fails one with an edge more than 11px to the side or 2px up or down of this: left-aligned, centred and right-aligned content are three different looks. The phone artboard may place it otherwise; that is judged on the phone rows alone.'
	].join('\n');

	test('the brief names the box, the block and its alignment, and how far the tester lets it move', () => {
		const rows = part('Sign-out footer', { box, picture: 'main-2.png', inner: stated });
		expect(innerBrief(rows)).toEqual([told]);
		expect(partFacts('section', rows)).toContain(told);
		const left = { box: footer.button, content: { x: 42, y: 36, width: 89, height: 18 } };
		expect(innerBrief({ ...rows, inner: left })[0]).toContain(
			'89x18 px at 42,36 of the part: left-aligned in the box (18px of it left of them, 244px right)'
		);
		const right = { box: footer.button, content: { x: 280, y: 35, width: 86, height: 17 } };
		expect(innerBrief({ ...rows, inner: right })[0]).toContain(': right-aligned in the box (');
	});

	test('a part without the fact is told nothing of it', () => {
		expect(innerBrief(part('Plain label', { box }))).toEqual([]);
		expect(partFacts('section', part('Plain label', { box })).join('\n')).not.toContain('Place,');
	});
});
