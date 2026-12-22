import { execFileSync } from 'node:child_process';
import {
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	symlinkSync,
	writeFileSync
} from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import type { MovedPicture, PictureSets } from './partPicture.types';

/** Hides every glyph and keeps every box, so two prototypes that differ only in words look alike. */
export const BLANK_TEXT =
	'<style>*,*::before,*::after,::placeholder{-webkit-text-fill-color:transparent!important;' +
	'text-shadow:none!important;text-decoration-color:transparent!important;' +
	'caret-color:transparent!important}</style>';

const pictures = (dir: string) => new Set(readdirSync(dir).filter((name) => name.endsWith('.png')));

const read = (dir: string, name: string) => PNG.sync.read(readFileSync(join(dir, name)));

/** Where two same-sized pictures differ, as left, top, right, bottom; null when they do not. */
function changedBox(a: PNG, b: PNG): number[] | null {
	const box = [a.width, a.height, -1, -1];
	for (let at = 0; at < a.data.length; at += 4) {
		if (a.data.readUInt32BE(at) === b.data.readUInt32BE(at)) continue;
		const x = (at / 4) % a.width;
		const y = Math.floor(at / 4 / a.width);
		box[0] = Math.min(box[0], x);
		box[1] = Math.min(box[1], y);
		box[2] = Math.max(box[2], x);
		box[3] = Math.max(box[3], y);
	}
	return box[2] < 0 ? null : box;
}

function difference(sets: PictureSets, name: string): string | null {
	const sized = read(sets.approved, name);
	const fresh = read(sets.next, name);
	if (sized.width !== fresh.width || sized.height !== fresh.height)
		return `size ${sized.width}x${sized.height} became ${fresh.width}x${fresh.height}`;
	const before = read(sets.blankApproved, name);
	const after = read(sets.blankNext, name);
	if (before.width !== after.width || before.height !== after.height)
		return 'boxes moved: the size differs with the words hidden';
	const box = changedBox(before, after);
	return box && `boxes moved inside ${box.join(',')}`;
}

function fault(sets: PictureSets, name: string, approved: Set<string>, next: Set<string>) {
	if (!next.has(name)) return 'not captured any more';
	if (!approved.has(name)) return 'new, with no approved picture';
	return difference(sets, name);
}

/**
 * Every picture that is not the approved one by layout: gone, added, another size, or other pixels
 * once the words are hidden. A picture that varies between two takes of one version is marked.
 */
export function comparePictures(sets: PictureSets, expected: string[] = []): MovedPicture[] {
	const approved = pictures(sets.approved);
	const next = pictures(sets.next);
	const moved: MovedPicture[] = [];
	for (const name of [...new Set([...approved, ...next])].sort()) {
		const what = fault(sets, name, approved, next);
		if (!what) continue;
		const id = name.slice(0, -4);
		const unstable =
			existsSync(join(sets.blankAgain, name)) &&
			existsSync(join(sets.blankApproved, name)) &&
			!readFileSync(join(sets.blankAgain, name)).equals(
				readFileSync(join(sets.blankApproved, name))
			);
		moved.push({ id, what, expected: expected.includes(id), unstable });
	}
	return moved;
}

/** One process for each take: a second capture in the same process has stalled. */
function capture(source: string, out: string, version: string) {
	const cli = fileURLToPath(new URL('../../../../index.ts', import.meta.url));
	execFileSync(
		process.execPath,
		[cli, 'plan', 'reference-crops', source, '--preview', '--out', out].concat([
			'--artifact',
			'layout-check',
			'--prototype-version',
			version
		]),
		{ stdio: ['ignore', 'ignore', 'inherit'], timeout: 600_000 }
	);
	return join(out, 'reference-crops');
}

/** A page that hides its words, beside links to what the prototype loads. It may be read-only. */
export function blanked(source: string, copy: string) {
	mkdirSync(copy, { recursive: true });
	for (const name of readdirSync(dirname(source)))
		if (name !== basename(source)) symlinkSync(join(dirname(source), name), join(copy, name));
	const page = join(copy, basename(source));
	writeFileSync(page, readFileSync(source, 'utf8') + BLANK_TEXT);
	return page;
}

/** Usage: <approved pictures> <approved page> <new page> <new version> <out> [expected ids file] */
function main(args: string[]) {
	const [approved, oldPage, newPage, version, out, list] = args.map((arg, at) =>
		at === 3 ? arg : resolve(arg)
	);
	const old = blanked(oldPage, join(out, 'blank-approved-page'));
	const sets: PictureSets = {
		approved,
		next: capture(newPage, join(out, 'new'), version),
		blankApproved: capture(old, join(out, 'blank-approved'), 'approved'),
		blankAgain: capture(old, join(out, 'blank-again'), 'approved'),
		blankNext: capture(
			blanked(newPage, join(out, 'blank-new-page')),
			join(out, 'blank-new'),
			version
		)
	};
	const expected = list ? readFileSync(list, 'utf8').split(/\s+/).filter(Boolean) : [];
	const moved = comparePictures(sets, expected);
	writeFileSync(join(out, 'moved.json'), JSON.stringify(moved, null, 2) + '\n');
	for (const row of moved)
		process.stdout.write(
			`${row.expected ? 'expected  ' : 'UNEXPECTED'} ${row.id}: ${row.what}` +
				`${row.unstable ? ' (varies between takes: check by eye)' : ''}\n`
		);
	const surprises = moved.filter((row) => !row.expected).length;
	process.stdout.write(`${moved.length} moved, ${surprises} unexpected.\n`);
}

if (import.meta.main) main(process.argv.slice(2));
