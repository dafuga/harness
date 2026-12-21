import { expect, test } from 'vitest';
import { PNG } from 'pngjs';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { comparePixels } from '../scripts/shared-checks/checkUnitPixels';
import {
	manifestHash,
	readReference,
	referencePath,
	digest
} from '../scripts/shared-checks/checkUnitReferences';
const shot = {
	id: 'component-TaskCard-default-phone',
	kind: 'component',
	part: 'TaskCard',
	state: 'default',
	viewport: 'phone',
	route: 'tasks'
} as const;
function picture(value: number, width = 3) {
	const png = new PNG({ width, height: 2 });
	png.data.fill(255);
	png.data[0] = value;
	return PNG.sync.write(png);
}
test('one pixel above the channel allowance fails, even in an otherwise matching crop', () => {
	const ref = picture(0);
	expect(comparePixels(ref, picture(3)).different).toBe(0);
	const mismatch = comparePixels(ref, picture(4));
	expect(mismatch.different).toBe(1);
	expect(PNG.sync.read(mismatch.diff!).width).toBe(3);
	expect(comparePixels(ref, picture(0, 2)).different).toBe(2);
});
test('a local capture cannot create a baseline and a plan must bind approved prototype bytes', () => {
	const root = mkdtempSync(join(tmpdir(), 'crop-test-'));
	try {
		const dir = join(root, referencePath),
			bytes = picture(0);
		mkdirSync(join(dir, 'reference-crops'), { recursive: true });
		const file = 'reference-crops/' + shot.id + '.png';
		writeFileSync(join(dir, file), bytes);
		expect(() => readReference(root, shot)).toThrow(/manifest/i);
		const crop = { ...shot, file, width: 3, height: 2, bytes: bytes.length, sha256: digest(bytes) };
		const body = {
			schemaVersion: 1,
			prototype: {
				artifact: 'Mkdmryjnj1QL6DHTYBZ91L',
				version: 'fixture',
				sha256: digest('fixture')
			},
			approval: {
				status: 'unapproved',
				approvedBy: 'Daniel',
				approvedAt: '2026-12-21T10:00:00Z',
				proofSha256: digest('test proof')
			},
			mockFixture: { sha256: digest('fixture'), designOnlyHidden: true },
			viewports: { phone: { width: 390, height: 844, deviceScaleFactor: 1 } },
			crops: { [shot.id]: crop }
		};
		function publish() {
			const manifestSha256 = manifestHash(body);
			writeFileSync(join(dir, 'reference-crops.json'), JSON.stringify({ ...body, manifestSha256 }));
			writeFileSync(
				join(dir, 'plan.json'),
				JSON.stringify({
					referenceCropsPath: 'reference-crops.json',
					referenceCropsSha256: manifestSha256
				})
			);
		}
		publish();
		expect(() => readReference(root, shot)).toThrow(/approval/i);
		body.approval.status = 'approved';
		publish();
		expect(readReference(root, shot).image).toEqual(bytes);
		expect(() => readReference(root, { ...shot, state: 'empty' })).toThrow(/identity/i);
		writeFileSync(join(dir, file), picture(4));
		expect(() => readReference(root, shot)).toThrow(/integrity/i);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});
