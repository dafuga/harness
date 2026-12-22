import { basename } from 'node:path';
import { checkGit } from '../../../../../scripts/shared-checks/checkGit';
import { imports } from '../../build-command/UIBuildFactory/existingUiFiles';

const component = /^packages\/(?:hub|reports)\/src\/(?:[\w-]+\/)*(\w+)\.svelte$/;

/** Every component drawn inside a file, however deep. */
function drawnInside(root: string, start: readonly string[], tracked: ReadonlySet<string>) {
	const seen = new Set(start);
	for (const file of seen)
		for (const path of imports(root, [file]))
			if (path.endsWith('.svelte') && tracked.has(path)) seen.add(path);
	for (const file of start) seen.delete(file);
	return new Set([...seen].map((file) => basename(file, '.svelte')));
}

/**
 * The parts from small to large: a part comes after every part it draws, so a fix in a small one
 * is there before the larger one is measured. The page comes last, on its own.
 */
export function partWaves(root: string, page: string, parts: readonly string[]) {
	const tracked = checkGit(root, ['ls-files', '-z']).split('\0');
	const files = new Set(tracked.filter((path) => component.test(path)));
	const inside = new Map(
		parts.map((part) => {
			const own = [...files].filter((path) => basename(path, '.svelte') === part);
			return [part, drawnInside(root, own, files)];
		})
	);
	const waves: string[][] = [];
	let left = parts.filter((part) => part !== page);
	while (left.length) {
		const ready = left.filter((part) =>
			left.every((other) => other === part || !inside.get(part)!.has(other))
		);
		// Two parts that draw each other go together.
		const wave = ready.length ? ready : left;
		waves.push(wave);
		left = left.filter((part) => !wave.includes(part));
	}
	if (parts.includes(page)) waves.push([page]);
	return waves;
}
