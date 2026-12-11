import { describe, expect, test } from 'vitest';
import {
	areaFailures,
	backgroundFailures,
	frameFailures,
	inkFailures,
	pictureFailures
} from '../../../src/commands/development-tooling/build-command/part-tester/partPictureChecks';
import {
	contentFailures,
	sizeFailures
} from '../../../src/commands/development-tooling/build-command/part-tester/partPictureShape';
import type {
	PictureFacts,
	PictureMeasure
} from '../../../src/commands/development-tooling/build-command/part-tester/partPicture.types';
import { pictureFacts } from '../../../src/commands/development-tooling/build-command/part-tester/pictureFacts';
import { halves, roomAbove, shadowed, tones } from './partPictureDraw';

const ring: PictureFacts['frame']['sides'] = ['top', 'right', 'bottom', 'left'];
const asDrawn = 'as the design crop draws it';

/** The Schedule button as its design crop draws it: light yellow, bordered, round corners. */
const design: PictureFacts = {
	...{ width: 103, height: 34, outside: tones.page, background: tones.soft, filled: true },
	palette: [
		{ rgb: tones.soft, share: 0.75 },
		{ rgb: tones.line, share: 0.07 },
		{ rgb: tones.ink, share: 0.05 }
	],
	frame: { sides: ring, colour: tones.line, radius: 8.5, corners: 'rounded' },
	content: { x: 16, y: 11, width: 72, height: 11 },
	strong: { x: 16, y: 11, width: 72, height: 11 },
	ink: 245
};
/** What a content row says it measures, and how it names the strong pixels beside the box. */
const measured =
	'the content (text and icons, lines and faint shadows: the box around everything drawn that is not background)';
const strong = 'the strongly contrasting pixels alone';
const built = (change: Partial<PictureFacts>): PictureFacts => ({ ...design, ...change });
const measure = (seen: PictureFacts, difference = 0): PictureMeasure => ({
	...{ crop: 'plan/shared-2.png', built: 'out/shared-2.built-111x42.png' },
	...{ design, seen, difference }
});

describe('what the picture proof says of a built part', () => {
	test('a part that measures as its crop does has nothing against it', () => {
		const near = built({ width: 101, height: 32, background: [247, 232, 182], ink: 230 });
		expect(pictureFailures(measure(near, 0.05), 'shared-2.png', '1440x960')).toEqual([]);
	});

	test('size, background and colour areas name the design value and the built one', () => {
		expect(sizeFailures(design, built({ width: 95 }))).toEqual([
			[
				'the part 103x34 px, the size the design crop draws it (each side within 2px or 4%)',
				'95x34 px'
			]
		]);
		const dark = built({ background: tones.dark, palette: [{ rgb: tones.dark, share: 0.8 }] });
		expect(backgroundFailures(design, dark)).toEqual([
			[
				`background rgb(246,231,180) (light yellow) behind the content, ${asDrawn}`,
				'background rgb(117,82,0) (dark brown)'
			]
		]);
		const mostly = '; the built part is mostly rgb(117,82,0) (dark brown)';
		expect(areaFailures(design, dark)).toEqual([
			[
				'rgb(246,231,180) (light yellow) over 75% of the part, as in the design crop',
				`that colour over 0% of the built part${mostly}`
			],
			[
				'rgb(226,194,98) (yellow) over 7% of the part, as in the design crop',
				`that colour over 0% of the built part${mostly}`
			]
		]);
		// A colour the design does not have at all: the red of a part that also keeps the yellow.
		const red = built({ palette: [...design.palette, { rgb: [220, 30, 30], share: 0.3 }] });
		expect(areaFailures(design, red)).toEqual([
			[
				'no large area of rgb(220,30,30) (red): the design crop has it over 0% of the part',
				'over 30% of the built part'
			]
		]);
	});

	test('two flat areas a hair apart in colour in the two pictures are no colour area row', () => {
		// Run hlgx82: the track is 7.8 from its white pill in the design crop and 8.1 as built.
		const [crop, seen] = [tones.track, tones.builtTrack].map((grey) =>
			pictureFacts(halves(tones.pill, grey))
		);
		expect(areaFailures(crop, seen)).toEqual([]);
	});
});

describe('the background and frame the picture proof names', () => {
	test('a part with no background of its own is told from one that paints another', () => {
		const through = built({ background: tones.page, filled: false });
		expect(backgroundFailures(design, through)[0][1]).toBe(
			'no background of its own: rgb(242,245,250) (light grey) shows from behind the part'
		);
		const bare = { ...design, background: tones.page, filled: false };
		expect(backgroundFailures(bare, design)[0][0]).toBe(
			'no background of its own: the design crop shows rgb(242,245,250) (light grey) behind the part, the colour around it'
		);
		// The colour around the part shows in its round corners: it is no colour of the part.
		const corners = { rgb: tones.page, share: 0.2 };
		const square = built({ palette: [...design.palette, corners] });
		expect(areaFailures(design, square)).toEqual([]);
	});

	test('border and corners', () => {
		const none = built({ frame: { sides: [], radius: 8.5, corners: 'rounded' } });
		expect(frameFailures(design, none)).toEqual([
			[`a border rgb(226,194,98) (yellow) on all four sides, ${asDrawn}`, 'no border line']
		]);
		const under = built({ frame: { ...design.frame, sides: ['bottom'] } });
		expect(frameFailures(design, under)[0][1]).toBe(
			'a border rgb(226,194,98) (yellow) on the bottom'
		);
		const grey = built({ frame: { ...design.frame, colour: [150, 150, 150] } });
		expect(frameFailures(design, grey)[0][1]).toBe(
			'a border rgb(150,150,150) (grey) on all four sides'
		);
		const pill = built({ frame: { ...design.frame, radius: 17, corners: 'pill' } });
		expect(frameFailures(design, pill)).toEqual([
			[`rounded corners (radius about 9px), ${asDrawn}`, 'pill corners (radius about 17px)']
		]);
		const tight = built({ frame: { ...design.frame, radius: 4 } });
		expect(frameFailures(design, tight)[0][1]).toBe('rounded corners (radius about 4px)');
		const close = built({ frame: { ...design.frame, radius: 7 } });
		expect(frameFailures(design, close)).toEqual([]);
	});
});

describe('the content and the whole picture in the picture proof', () => {
	test('where the content sits and how heavy it is', () => {
		const at = { x: 5, y: 11, width: 72, height: 11 };
		expect(contentFailures(design, built({ content: at, strong: at }))).toEqual([
			[
				`${measured} 72x11 px at 16,11 from its top left corner, as in the design crop; ${strong} (no faint edge or shadow) 72x11 px at 16,11`,
				`72x11 px at 5,11 from its top left corner; ${strong} 72x11 px at 5,11`
			]
		]);
		const moved = built({ content: { x: 15, y: 13, width: 72, height: 11 } });
		expect(contentFailures(design, moved)).toEqual([]);
		expect(contentFailures(design, built({ content: undefined }))[0][1]).toBe(
			'nothing drawn on the background'
		);
		expect(inkFailures(design, built({ ink: 154.4 }))).toEqual([
			[
				'text and icons as heavy as in the design crop: 245 pixels of full contrast against the background (within 15%)',
				'154.4 pixels: 37% lighter (thinner, smaller or paler)'
			]
		]);
		expect(inkFailures(design, built({ ink: 290 }))[0][1]).toMatch(/^290 pixels: 18% heavier/);
		expect(inkFailures(design, built({ ink: 270 }))).toEqual([]);
	});

	test('the whole picture is the backstop, and every failure is a picture row of the crop', () => {
		const where = { x: 22, y: 1, width: 29, height: 10 };
		const said = pictureFailures({ ...measure(design, 0.11), where }, 'shared-8.png', '1440x960');
		expect(said).toEqual([
			{
				...{ row: 'shared-8.png', check: 'picture', viewport: '1440x960' },
				expected:
					'what the built part draws (text, icons, lines) matches the design crop: at most 6% of those pixels without a like pixel within 2px',
				seen: '11% without one, mostly within 29x10 px at 22,1 of the part: another shape, size, weight, colour or place'
			}
		]);
		// Contrast against another background is another measure: only the background is told.
		const dark = built({ background: tones.dark, ink: 400 });
		const told = pictureFailures(measure(dark), 'shared-2.png', '1440x960');
		expect(told.map((failure) => failure.expected.slice(0, 10))).toEqual(['background']);
	});
});

describe('what a content row and a size row say they measure', () => {
	test('a faint shadow only the design crop draws is named as that, not as content that moved', () => {
		// Run hlgx82: a pill's soft shadow stretched the design's box 13px; no letter had moved.
		const [crop, seen] = [shadowed(14), shadowed(0)].map((part) => pictureFacts(part));
		expect(contentFailures(crop, seen)).toEqual([
			[
				`${measured} 74x8 px at 26,10 from its top left corner, as in the design crop; ${strong} (no faint edge or shadow) 60x8 px at 40,10`,
				`60x8 px at 40,10 from its top left corner; ${strong} 60x8 px at 40,10: a faint edge or shadow (14px on the left) is in the design crop and not in the built part; the strongly contrasting pixels are where the design crop has them`
			]
		]);
		expect(contentFailures(seen, crop)[0][1]).toContain(
			'a faint edge or shadow (14px on the left) is in the built part and not in the design crop'
		);
		expect(crop).toMatchObject({ content: { x: 26, width: 74 }, strong: { x: 40, width: 60 } });
	});

	test('a size row of pictures that show room around the part says so beside the sizes', () => {
		// Run hlgx82: a part 678x44 and 678x48 px in pictures of 678x48 and 678x52 px.
		const [crop, seen] = [44, 48].map((height) => pictureFacts(roomAbove(height)));
		expect(sizeFailures(crop, seen)).toEqual([
			[
				'the part 100x44 px, the size the design crop draws it (each side within 2px or 4%)',
				'100x48 px; these sizes are the part alone: each picture also shows room around it (4px above it), so a picture file is larger than its part by that room'
			]
		]);
	});
});
