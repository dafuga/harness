import { checkGit } from '../checkGit';
import { dependencies, graph } from '../checkUnitGraph';
import { unitJobs } from '../checkUnitJobs';

/** The commits since main that touched what a failing test or picture is built from. */
export function blame(root: string, base: string, head: string, id: string): string[] {
	const paths = checkGit(root, ['ls-files', '-z']).split('\0').filter(Boolean);
	const name = id.split(' ')[0]!;
	const files = paths.includes(name)
		? [name]
		: (unitJobs(root, undefined, true).find((job) => job.id === id)?.files ?? []);
	const all = files.length ? [...dependencies(graph(root, paths), files)] : [];
	const log = ['log', '--no-merges', '--format=%h %s', base + '..' + head];
	const found = all.length ? checkGit(root, [...log, '--', ...all]) : '';
	return (found || checkGit(root, log)).split('\n').filter(Boolean).slice(0, 5);
}
