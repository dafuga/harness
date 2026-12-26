import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import {
	joinCrops,
	pictureFiles,
	pictureFolder,
	pictureKey,
	pictureSetsPath,
	readPictureSets,
	referencePath,
	withTablet
} from '../scripts/shared-checks/TestFactory/pictureSets';
import type { Manifest, Shot } from '../scripts/shared-checks/checkUnitProtocol.types';

const final = 'output/build-plans/prototypes/harness-hub-final/demo';
const shot = (part: string, state = 'default'): Shot => ({
	id: `component-${part}-${state}-phone`,
	kind: 'component',
	part,
	state,
	viewport: 'phone',
	route: ''
});
const crop = (part: string, sha256: string, state = 'default') =>
	({ ...shot(part, state), sha256 }) as unknown as Manifest['crops'][string];
let root = '';
const save = (path: string, value: unknown) => {
	mkdirSync(join(root, path, '..'), { recursive: true });
	writeFileSync(join(root, path), JSON.stringify(value));
};
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'picture-sets-'));
	save(final + '/reference-crops.json', { viewports: { phone: {}, tablet: {}, desktop: {} } });
	save(pictureSetsPath, { ListRow: final, 'AppShell-demo': final });
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

test('only the parts of a planned page use the new set, and only they get a tablet picture', () => {
	expect(pictureFolder(root, shot('ListRow'))).toBe(final);
	expect(pictureFolder(root, shot('TaskCard'))).toBe(referencePath);
	expect(pictureFolder(root, shot('AppShell', 'demo-empty'))).toBe(final);
	expect(pictureFolder(root, shot('AppShell', 'tasks-empty'))).toBe(referencePath);
	const ids = withTablet(root, [shot('ListRow'), shot('TaskCard')]).map(({ id }) => id);
	expect(ids).toEqual([
		'component-ListRow-default-phone',
		'component-ListRow-default-tablet',
		'component-TaskCard-default-phone'
	]);
});

test('a part never mixes pictures of two sets', () => {
	const old = {
		a: crop('ListRow', 'old'),
		b: crop('ListRow', 'old', 'empty'),
		c: crop('TaskCard', 'old')
	};
	const next = { a: crop('ListRow', 'new'), c: crop('TaskCard', 'new') };
	expect(joinCrops(old, { ListRow: final }, () => next)).toEqual({ a: next.a, c: old.c });
	const files = pictureFiles({ ListRow: final }, { id: shot('ListRow').id, shot: shot('ListRow') });
	expect(files.every((file) => file.startsWith(final + '/'))).toBe(true);
});

test('a set outside the approved folder is refused', () => {
	save(pictureSetsPath, { ListRow: '../elsewhere' });
	expect(() => pictureFolder(root, shot('ListRow'))).toThrow('Unknown picture set');
});

test('every final picture in the repository is one the list uses', () => {
	const repo = join(import.meta.dirname, '..');
	const finals = referencePath + '-final';
	const crops = (dir: string): Manifest['crops'] =>
		JSON.parse(readFileSync(join(repo, dir, 'reference-crops.json'), 'utf8')).crops;
	const sets = readPictureSets(repo);
	const unused = readdirSync(join(repo, finals)).flatMap((folder) =>
		Object.values(crops(`${finals}/${folder}`)).filter((picture) => {
			const used = sets[pictureKey(picture)];
			return !used || !(picture.id in crops(used));
		})
	);
	expect(unused.map((picture) => picture.id)).toEqual([]);
});
