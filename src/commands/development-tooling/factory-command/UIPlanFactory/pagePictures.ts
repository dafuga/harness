import { existsSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkedManifest } from '../../../../../scripts/shared-checks/checkUnitReferences';
import {
	pictureKey,
	pictureSetsPath,
	readPictureSets
} from '../../../../../scripts/shared-checks/TestFactory/pictureSets';
import type { PlannedPart } from './pageParts.types';

const finals = 'output/build-plans/prototypes/harness-hub-final';

/**
 * Point the page, its frame and its components at the approved set that shows the page.
 * Every other part keeps the pictures it has, so planning one page moves nobody else's target.
 */
export function choosePictures(
	root: string,
	page: string,
	route: string | undefined,
	parts: readonly PlannedPart[]
) {
	const top = join(root, finals);
	const folders = existsSync(top) ? readdirSync(top).sort() : [];
	const planned = new Set(parts.map(({ name }) => name));
	if (route) planned.add(`AppShell-${route}`);
	const found = folders.flatMap((folder) => {
		const { crops } = checkedManifest(join(top, folder));
		const keys = new Set(Object.values(crops).map(pictureKey));
		return keys.has(page) ? [{ dir: `${finals}/${folder}`, keys }] : [];
	});
	if (found.length > 1)
		throw Error(`${page} has pictures in ${found.map(({ dir }) => dir).join(' and ')}`);
	const [set] = found;
	if (!set) return undefined;
	const sets = readPictureSets(root);
	for (const key of set.keys) if (planned.has(key)) sets[key] = set.dir;
	const sorted = Object.fromEntries(Object.entries(sets).sort(([a], [b]) => (a < b ? -1 : 1)));
	writeFileSync(join(root, pictureSetsPath), JSON.stringify(sorted, null, '\t') + '\n');
	return set.dir;
}
