import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { judgePicture } from '../../../src/commands/development-tooling/build-command/part-tester/partPicture';
import { pictureFailures } from '../../../src/commands/development-tooling/build-command/part-tester/partPictureChecks';
import { comparePictures } from '../../../src/commands/development-tooling/build-command/part-tester/pictureDifference';
import { pictureFacts } from '../../../src/commands/development-tooling/build-command/part-tester/pictureFacts';
import {
	innerContent,
	innerMeasure
} from '../../../src/commands/development-tooling/build-command/part-tester/pictureInner';
import type {
	DesignProof,
	InnerContent,
	PartPicture
} from '../../../src/commands/development-tooling/build-command/part-tester/partPicture.types';
import type { PartReport } from '../../../src/commands/development-tooling/build-command/part-tester/partTester.types';
import { withTempDir } from '../../support/temporary';
import { asPng, centred, designed, drawFooter, footer, shifted } from './partInnerFixture';
import { drawPart, tones } from './partPictureDraw';

/** What the contract states of the footer: its one painted box and the block drawn on it. */
const stated: InnerContent = {
	box: footer.button,
	content: { x: 157, y: 35, width: 86, height: 17 }
};
const wanted =
	'the text and icons of the painted box 86x17 px at 157,35 of the part: centred in the box (133px of it left of them, 132px right), as the design crop draws them (each edge within 2px or 3% of the part)';
const leftAligned =
	'89x18 px at 42,36 of the part: left-aligned in the box (18px of it left of them, 244px right)';

/** The picture proof of a built footer, as the tester runs it on the files of a part's round. */
const judged = (built: PartPicture, inner?: InnerContent) =>
	withTempDir('part-inner-', async (folder) => {
		const shot = join(folder, 'main-2.built.png');
		writeFileSync(shot, asPng(built));
		const proof: DesignProof = {
			...{ crop: join(folder, 'main-2.png'), picture: drawFooter(designed), shot },
			...{ room: [0, 4, 0, 0], whole: false, seen: footer.box, inner }
		};
		const report: PartReport = {
			...{ part: 'Sign-out footer', kind: 'section', target: 'Footer.svelte', rows: 2 },
			...{ verdict: 'pass', failures: [], notes: [], screenshots: [] }
		};
		const failures = await judgePicture(proof, report, { viewport: '1440x900' });
		return { failures, picture: report.picture! };
	});

describe('where the content of a painted box sits, measured on a picture', () => {
	test('the content box of the footer is its button; the block drawn on the button is found inside', () => {
		const design = drawFooter(designed);
		const facts = pictureFacts(design);
		// The gap of drm77w: the content check stops at the painted box and never looks inside it.
		expect(facts.content).toEqual(footer.button);
		expect(innerContent(design, facts)).toEqual(stated);
		const retry = drawFooter(shifted);
		expect(innerContent(retry, pictureFacts(retry))).toEqual({
			box: footer.button,
			content: { x: 42, y: 36, width: 89, height: 18 }
		});
	});

	test('content drawn straight on the background, or a box with nothing on it, has no such fact', () => {
		const label = drawPart({ size: [120, 40], ink: [20, 12, 60, 14] });
		expect(innerContent(label, pictureFacts(label))).toBeUndefined();
		// A part that is itself the button: its content box is the block already, judged as before.
		const button = drawPart({ size: [120, 40], fill: tones.soft, ink: [20, 12, 60, 14] });
		expect(pictureFacts(button).content).toEqual({ x: 20, y: 12, width: 60, height: 14 });
		expect(innerContent(button, pictureFacts(button))).toBeUndefined();
		const empty = drawFooter();
		expect(innerContent(empty, pictureFacts(empty))).toBeUndefined();
	});
});

describe('a built part whose content moved inside an unchanged painted box', () => {
	test('the rejected retry of drm77w passes every older picture check: the false pass', () => {
		const [design, retry] = [drawFooter(designed), drawFooter(shifted)];
		const measure = { crop: 'main-2.png', built: 'b.png', ...comparePictures(design, retry) };
		expect(measure.seen.content).toEqual(measure.design.content);
		// Every text and icon pixel is unmatched, but the button's fill dilutes them under 6%.
		expect(measure.difference).toBeGreaterThan(0.02);
		expect(measure.difference).toBeLessThan(0.06);
		expect(pictureFailures(measure, 'main-2.png', '1440x900')).toEqual([]);
		const told = { ...measure, ...innerMeasure(stated, retry, measure.seen) };
		expect(told.inner).toEqual({
			design: stated,
			seen: { box: footer.button, content: { x: 42, y: 36, width: 89, height: 18 } }
		});
		expect(pictureFailures(told, 'main-2.png', '1440x900')).toEqual([
			{
				row: 'main-2.png',
				check: 'picture',
				viewport: '1440x900',
				expected: wanted,
				seen: leftAligned
			}
		]);
	});

	test('the tester fails that retry on the fact its contract states, and names the alignment', async () => {
		const { failures, picture } = await judged(drawFooter(shifted), stated);
		expect(failures).toEqual([
			{
				row: 'main-2.png',
				check: 'picture',
				viewport: '1440x900',
				expected: wanted,
				seen: leftAligned
			}
		]);
		expect(picture.inner?.seen?.content).toEqual({ x: 42, y: 36, width: 89, height: 18 });
	});

	test('a build that keeps the design alignment passes, a pixel or three off and a larger icon allowed', async () => {
		const same = await judged(drawFooter(designed), stated);
		expect(same.failures).toEqual([]);
		// The first build of drm77w: centred as the design, 92x18 at 154,34.
		const near = await judged(drawFooter(centred), stated);
		expect(near.failures).toEqual([]);
		expect(near.picture.inner?.seen?.content).toEqual({ x: 154, y: 34, width: 92, height: 18 });
	});
});

describe('a part the fact does not reach', () => {
	test('a contract from before the fact is judged as before: the retry still passes it', async () => {
		const { failures, picture } = await judged(drawFooter(shifted));
		expect(failures).toEqual([]);
		expect(picture.inner).toBeUndefined();
	});

	test('a built part that draws no painted box there is left to the checks that tell so', () => {
		const bare = drawPart({ size: [399, 93], ink: [42, 36, 89, 18] });
		expect(innerMeasure(stated, bare, pictureFacts(bare))).toEqual({ inner: { design: stated } });
		const measure = { crop: 'c.png', built: 'b.png', ...comparePictures(bare, bare) };
		const told = { ...measure, inner: { design: stated } };
		expect(pictureFailures(told, 'c.png', '1440x900')).toEqual([]);
		expect(innerMeasure(undefined, bare, pictureFacts(bare))).toEqual({});
	});
});
