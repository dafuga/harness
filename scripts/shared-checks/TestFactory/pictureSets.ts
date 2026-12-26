import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkGit } from '../checkGit';
import type { Manifest, Shot, UnitJob } from '../checkUnitProtocol.types';

import { referencePath } from '../../../src/commands/development-tooling/factory-command/UIPlanFactory/pageParts';
export { referencePath };
/** Which parts already use a newer approved picture set. `harness plan page` writes it. */
export const pictureSetsPath = referencePath + '/picture-sets.json';
export type PictureSets = Record<string, string>;
export const pagePlanPath = (page: string) => `${referencePath}/pages/${page}.json`;
type Read = (path: string) => string | undefined;

const folder = /^output\/build-plans\/prototypes\/harness-hub-final\/[\w-]+$/;
export const screenSizes = {
	phone: { width: 390, height: 844 },
	tablet: { width: 834, height: 1194 },
	desktop: { width: 1440, height: 900 }
};

/** @pure The screen of a picture; a set taken on another size is refused. */
export function screenOf({ viewports }: Pick<Manifest, 'viewports'>, viewport: Shot['viewport']) {
	const taken = viewports[viewport];
	const { width, height } = screenSizes[viewport];
	if (taken?.width !== width || taken?.height !== height || taken?.deviceScaleFactor !== 1)
		throw Error('Prototype viewport mismatch');
	return { width, height };
}

/** @pure The part a picture belongs to; the app frame has its own pictures for each page. */
export function pictureKey({ part, state }: Pick<Shot, 'part' | 'state'>) {
	return part === 'AppShell' ? `AppShell-${state.split('-')[0]}` : part;
}

const onDisk =
	(root: string): Read =>
	(path) =>
		existsSync(join(root, path)) ? readFileSync(join(root, path), 'utf8') : undefined;
const atCommit =
	(root: string, commit: string): Read =>
	(path) =>
		checkGit(root, ['ls-tree', '--name-only', commit, '--', path])
			? checkGit(root, ['show', `${commit}:${path}`])
			: undefined;

function parseSets(text: string | undefined): PictureSets {
	const sets = JSON.parse(text ?? '{}') as PictureSets;
	for (const dir of Object.values(sets))
		if (!folder.test(dir)) throw Error('Unknown picture set ' + dir);
	return sets;
}
export const readPictureSets = (root: string) => parseSets(onDisk(root)(pictureSetsPath));

/** The folder that holds the approved picture of this shot. */
export function pictureFolder(root: string, shot: Pick<Shot, 'part' | 'state'>) {
	return readPictureSets(root)[pictureKey(shot)] ?? referencePath;
}

type Crops = Manifest['crops'];
/** @pure A part's pictures all come from one set, never from two. */
export function joinCrops(base: Crops, sets: PictureSets, load: (dir: string) => Crops): Crops {
	const rows = Object.entries(base).filter(([, crop]) => !sets[pictureKey(crop)]);
	for (const dir of new Set(Object.values(sets)))
		rows.push(...Object.entries(load(dir)).filter(([, crop]) => sets[pictureKey(crop)] === dir));
	return Object.fromEntries(rows);
}

/** The approved pictures of another commit; none when it has no manifest. */
export function cropsAt(root: string, commit: string): Crops {
	const read = atCommit(root, commit);
	const load = (dir: string): Crops => {
		const text = read(dir + '/reference-crops.json');
		return text ? (JSON.parse(text) as Manifest).crops : {};
	};
	return joinCrops(load(referencePath), parseSets(read(pictureSetsPath)), load);
}

/** Adds the tablet picture for every part whose set has that size. */
export function withTablet(root: string, shots: readonly Shot[]): Shot[] {
	const sets = readPictureSets(root);
	const read = onDisk(root);
	const has = new Set(
		[...new Set(Object.values(sets))].filter((dir) => {
			const text = read(dir + '/reference-crops.json');
			return text !== undefined && 'tablet' in (JSON.parse(text) as Manifest).viewports;
		})
	);
	return shots.flatMap((shot) =>
		shot.viewport === 'phone' && has.has(sets[pictureKey(shot)] ?? '')
			? [shot, { ...shot, viewport: 'tablet', id: shot.id.replace(/phone$/, 'tablet') }]
			: [shot]
	);
}

/** The files a picture is judged by, all of them part of its cached result. */
export function pictureFiles(sets: PictureSets, job: Pick<UnitJob, 'id' | 'shot'>): string[] {
	if (!job.shot) return [];
	const dir = sets[pictureKey(job.shot)] ?? referencePath;
	const own = ['plan.json', 'reference-crops.json', `reference-crops/${job.id}.png`];
	return own.map((file) => `${dir}/${file}`);
}

/** The records a landing may change for this picture; a change to one checks only its parts. */
export function plannedFiles(root: string, part: string, shot: Shot): string[] {
	const dir = readPictureSets(root)[pictureKey(shot)];
	const pictures = dir
		? [pictureSetsPath, ...pictureFiles({ [pictureKey(shot)]: dir }, { id: shot.id, shot })]
		: [];
	const plan = pagePlanPath(part);
	return shot.kind === 'page' && existsSync(join(root, plan)) ? [...pictures, plan] : pictures;
}

export function pictureJobs(root: string, part: string, shots: Shot[], files: string[]): UnitJob[] {
	return withTablet(root, shots).map((shot) => ({
		id: shot.id,
		shot,
		files: files.concat(plannedFiles(root, part, shot))
	}));
}
