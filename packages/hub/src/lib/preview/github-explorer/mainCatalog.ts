import { execFileSync } from 'node:child_process';
import { hubExplorerParts } from '../../../routes/api/[...path]/hub-projection-service/hub-explorer-parts/hubExplorerLoad';
import type { HubSourceContext } from '../../../utils/development-tooling/hubSource';

function git(...args: string[]) {
	return execFileSync('git', ['--no-replace-objects', ...args], {
		encoding: 'utf8',
		maxBuffer: 32 * 1024 * 1024
	}).trimEnd();
}

export function publicHead() {
	const commit = git('ls-remote', 'https://github.com/dafuga/harness.git', 'refs/heads/main').split(
		'\t'
	)[0];
	if (!/^[a-f0-9]{40}$/.test(commit) || git('rev-parse', 'origin/main') !== commit)
		throw Error('Fetch public main before packaging');
	return commit;
}

export function readBlobs(entries: HubSourceContext['entries']) {
	const result = new Map<string, Buffer>();
	if (!entries.length) return result;
	const data = execFileSync('git', ['--no-replace-objects', 'cat-file', '--batch'], {
		input: entries.map((e) => e.sha + '\n').join(''),
		maxBuffer: 128 * 1024 * 1024
	});
	let offset = 0;
	for (const entry of entries) {
		const end = data.indexOf(10, offset);
		const [sha, type, size] = data.toString('ascii', offset, end).split(' ');
		if (sha !== entry.sha || type !== 'blob' || !/^\d+$/.test(size))
			throw Error('Unexpected git object');
		result.set(entry.path, data.subarray(end + 1, end + 1 + Number(size)));
		offset = end + 2 + Number(size);
	}
	return result;
}

export async function mainCatalog() {
	const commit = publicHead();
	const entries = git('ls-tree', '-rz', commit)
		.split('\0')
		.filter(Boolean)
		.map((line) => {
			const [header, path] = line.split('\t');
			const [mode, type, sha] = header.split(' ');
			return { mode, type, sha, path };
		})
		.filter(
			(e) => e.type === 'blob' && /^100(644|755)$/.test(e.mode)
		) as HubSourceContext['entries'];
	const metadata = readBlobs(
		entries.filter((e) =>
			/^(specification\/(units|scenarios)\/[^/]+|src\/[^/]+\/[^/]+\/(plan|designs\/[^/]+\/[^/]+)|designs\/factories\/[^/]+\/factory|output\/built-factories\/[^/]+\/receipt|harness\.build\.registry)\.(json|md|txt)$/.test(
				e.path
			)
		)
	);
	const changed = async () => git('diff', '--name-only', commit + '^', commit).split('\n');
	const context = {
		commit,
		entries,
		metadata,
		repository: { name: 'harness' },
		source: { changed }
	} as unknown as HubSourceContext;
	const data = await hubExplorerParts(context, 'harness', 'Harness');
	return {
		commit,
		entries,
		metadata,
		updated: git('show', '-s', '--format=%cs', commit),
		data,
		date: git(
			'show',
			'-s',
			'--format=%cI',
			git('rev-list', '--max-parents=0', commit).split('\n')[0]
		)
	};
}
if (import.meta.main) {
	const { data } = await mainCatalog();
	console.log(data.overview.counts, JSON.stringify(data).length);
	for (const group of Object.values(data.details))
		console.log(group.length, group[0]?.id, Object.keys(group[0] ?? {}));
}
