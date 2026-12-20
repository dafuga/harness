import { assert, expect, test, vi } from 'vitest';
import { hubHistory } from '../../src/utils/git-source-history/hubHistory';
import { hubSource } from '../../src/utils/development-tooling/hubSource';
import { actor, project, commit, projectionFixture } from '../support/projectionFixture';
test('history follows the last page on the same commit and owned paths', async () => {
	const f = projectionFixture(),
		seen: unknown[] = [];
	const commits = Array.from({ length: 21 }, (_, index) => ({
		hash: index === 0 ? commit : index.toString(16).padStart(40, '0'),
		subject: `feat: change ${index}`,
		authoredAt: new Date(Date.UTC(2026, 9, 21 - index)).toISOString()
	}));
	f.source.historyPage = async (_repo, input) => {
		seen.push(structuredClone(input));
		if (input.page === 1) return { commits: commits.slice(0, 20), complete: false, nextPage: 2 };
		return { commits: commits.slice(20), complete: true, nextPage: null };
	};
	const changed = vi.fn(() => {
		throw Error('Unbounded tree fanout forbidden');
	});
	f.source.changed = changed;
	const context = await hubSource({
		source: f.source,
		cache: f.cache,
		actor,
		project,
		ref: commit
	});
	const paths = ['src/example.ts', 'src/example.types.ts'];
	const first = await hubHistory(context, { paths: [...paths], page: 1 });
	expect(first).toMatchObject({ complete: false, nextPage: 2 });
	expect(first.entries).toHaveLength(20);
	assert.isNotNull(first.nextPage);
	const last = await hubHistory(context, { paths: [...paths], page: first.nextPage });
	expect(seen).toStrictEqual([
		{ commit, paths, page: 1, perPage: 20 },
		{ commit, paths, page: 2, perPage: 20 }
	]);
	expect(last).toMatchObject({ complete: true, nextPage: null });
	expect(last.entries).toHaveLength(1);
	const hashes = [...first.entries, ...last.entries].map((entry) => entry.commit);
	expect(hashes).toEqual(commits.map(({ hash }) => hash));
	expect(new Set(hashes).size).toBe(21);
	expect(changed).not.toHaveBeenCalled();
});
