import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { judgePicture } from '../../../src/commands/development-tooling/build-command/part-tester/partPicture';
import type {
	DesignProof,
	PartPicture,
	Rgb
} from '../../../src/commands/development-tooling/build-command/part-tester/partPicture.types';
import type { PartReport } from '../../../src/commands/development-tooling/build-command/part-tester/partTester.types';
import { withTempDir } from '../../support/temporary';
import { asPng } from './partInnerFixture';
import { dab, flat, rounded, tones } from './partPictureDraw';

/** The app's page, the body a dialog frame paints, and the placeholder a plan draws in a slot. */
const page: Rgb = [242, 239, 227];
const body: Rgb = [246, 245, 239];
const planned: Rgb = [246, 245, 240];
const [width, height] = [200, 120];
const box = { x: 0, y: 0, width, height };
/** The slot under the frame's header: most of the frame, edge to edge. */
const slot = { x: 0, y: 24, width, height: height - 24 };

/** A dialog frame: a header with a line of text over a slot that holds a stand-in child. */
function frame(header: Rgb, under: Rgb, within = slot): PartPicture {
	const picture = flat(width, height, header);
	dab(picture, under, rounded(within.x, within.y, [within.width, within.height], 0));
	if (within.y > 12) dab(picture, tones.ink, rounded(10, 8, [60, 8], 0));
	return { ...picture, box };
}

/** The picture proof of a built frame: its picture alone, and its example render on the app's page. */
const judged = (built: PartPicture, example: PartPicture, mask = slot) =>
	withTempDir('part-own-fill-', async (folder) => {
		const [shot, shown] = [
			join(folder, 'layout-1.built.png'),
			join(folder, 'layout-1.example.png')
		];
		writeFileSync(shot, asPng(built));
		writeFileSync(shown, asPng(example));
		const proof: DesignProof = {
			...{ crop: join(folder, 'layout-1.png'), picture: frame(tones.page, planned, mask), shot },
			...{ room: [0, 0, 0, 0], whole: false, seen: box, mask, example: shown, mustFill: true }
		};
		const report: PartReport = {
			...{ part: 'Dialog frame', kind: 'component', target: 'DialogFrame.svelte', rows: 1 },
			...{ verdict: 'pass', failures: [], notes: [], screenshots: [] }
		};
		const failures = await judgePicture(proof, report, { viewport: '1440x960' });
		return failures.map(({ expected, seen }) => `${expected} | ${seen}`);
	});

describe('the fill a layout paints itself, read on its example render', () => {
	test('a frame whose slot covers most of it still shows its own background', async () => {
		const built = frame(tones.page, body);
		expect(await judged(built, built)).toEqual([]);
	});

	test('a frame that paints no header of its own fails on the page colour, not on its slot', async () => {
		// Pictured alone the header looks right; on the app's page the page shows through it.
		const failures = await judged(frame(tones.page, body), frame(page, body));
		expect(failures).toEqual([
			'background rgb(242,245,250) (light grey) behind the content, as the design crop draws it | no background of its own: rgb(242,239,227) (light grey tinted yellow) shows from behind the part'
		]);
	});

	test('a frame with another header colour fails on that colour, not on its slot', async () => {
		const wrong = frame(tones.soft, body);
		const failures = (await judged(wrong, wrong)).join('\n');
		expect(failures).toContain(
			'no background of its own: rgb(246,231,180) (light yellow) shows from behind the part'
		);
		expect(failures).not.toContain('rgb(246,245,239)');
	});

	test('a frame that is all slot has no fill of its own to read', async () => {
		const built = frame(tones.page, body, box);
		expect(await judged(built, built, box)).toEqual([]);
	});
});
