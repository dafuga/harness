import { expect, test } from 'vitest';
import { PNG } from 'pngjs';
import { comparePair } from '../scripts/shared-checks/checkUnitBuildReference';

function pixel(value: number) {
	const image = new PNG({ width: 1, height: 1 });
	image.data.set([value, 0, 0, 255]);
	return PNG.sync.write(image);
}
const design = pixel(110),
	actual = pixel(111),
	changed = pixel(112);
test('first capture never approves itself even when it matches the prototype', () => {
	expect(comparePair(design, design, undefined, false)).toMatchObject({
		match: 100,
		buildPassed: false
	});
});
test('a one channel step fails build regression even within prototype antialiasing', () => {
	expect(comparePair(design, changed, actual, false)).toMatchObject({
		match: 100,
		buildPassed: false,
		buildMatch: 0
	});
});
test('design score is independent of approved build pixels and design acceptance', () => {
	const image = pixel(255);
	expect(comparePair(design, image, image, false)).toMatchObject({
		buildPassed: true,
		designPassed: false
	});
	expect(comparePair(design, image, image, true)).toMatchObject({
		match: 100,
		buildPassed: true,
		designPassed: true
	});
});

import { mkdtempSync, readFileSync, readdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { compareCapture } from '../scripts/shared-checks/checkUnitBuildReference';
import { digest, readReference } from '../scripts/shared-checks/checkUnitReferences';
const shot = {
	id: 'component-TaskCard-default-phone',
	part: 'TaskCard',
	kind: 'component',
	state: 'default',
	viewport: 'phone',
	route: 'tasks'
} as const;
const proposals = (dir: string) =>
	readdirSync(dir).filter(
		(n) => n.endsWith('.pending') && JSON.parse(readFileSync(join(dir, n), 'utf8')).build
	);
test('with no approved build reference the prototype is the only target', () => {
	const dir = mkdtempSync(join(tmpdir(), 'reference-first-'));
	try {
		const blank = PNG.sync.read(readReference(process.cwd(), shot).image);
		blank.data.fill(255);
		const run = compareCapture(process.cwd(), shot, PNG.sync.write(blank), join(dir, 'i'), dir);
		expect(run).toMatchObject({ error: 'Prototype target not reached', buildProposed: false });
		expect(proposals(dir)).toEqual([]);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});
test('one capture is checked against both references and a prototype change requires reapproval', () => {
	const dir = mkdtempSync(join(tmpdir(), 'reference-pair-'));
	try {
		const original = readReference(process.cwd(), shot).image;
		const run = (image: Buffer) =>
			compareCapture(process.cwd(), shot, image, join(dir, 'image'), dir);
		expect(run(original)).toMatchObject({ error: undefined, match: 100, buildProposed: true });
		const key = proposals(dir)[0].slice(0, 64);
		const approve = (key: string) => {
			writeFileSync(
				join(dir, key + '.receipt'),
				JSON.stringify({
					id: shot.id,
					key,
					actor: 'fixture',
					scope: 'build-reference',
					at: new Date().toISOString(),
					action: 'approve'
				})
			);
			writeFileSync(join(dir, digest(shot.id) + '.build'), key);
		};
		approve(key);
		expect(run(original)).toMatchObject({ buildPassed: true, match: 100, error: undefined });
		const other = PNG.sync.read(original);
		other.data[0] = other.data[0] ^ 1;
		expect(run(PNG.sync.write(other))).toMatchObject({
			buildPassed: false,
			designPassed: true,
			error: 'Build reference requires approval'
		});
		const stale = JSON.parse(readFileSync(join(dir, key + '.pending'), 'utf8'));
		stale.build.design = digest('older target');
		const body = JSON.stringify(stale);
		writeFileSync(join(dir, digest(body) + '.pending'), body);
		approve(digest(body));
		expect(run(original)).toMatchObject({
			buildPassed: true,
			designRequired: true,
			error: 'Build reference requires approval'
		});
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}, 15000);
