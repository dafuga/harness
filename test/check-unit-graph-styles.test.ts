import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { checkGit } from '../scripts/shared-checks/checkGit';
import { graph, vitestJobs } from '../scripts/shared-checks/checkUnitGraph';
import {
	linkStyleTest,
	styleTest,
	usedFiles
} from '../scripts/shared-checks/TestFactory/styleTestLink';
import { unitJobs } from '../scripts/shared-checks/checkUnitJobs';
import { appStyleTokensConfig } from '../packages/reports/src/configs/shared-primitives/appStyleTokensConfig';

const root = process.cwd();
const paths = checkGit(root, ['ls-files', '-z']).split('\0').filter(Boolean);
const wholeRepository = 60_000;
const picked = (file: string) => unitJobs(root, [file], true).map((job) => job.id);

test.each([
	'packages/hub/src/components/shared-primitives/tasks.css',
	'packages/reports/src/components/projects-sessions/hub-home/ListRowControl.svelte'
])(
	'a change to %s picks the style test and still what uses the file',
	(file) => {
		const ids = picked(file);
		expect(ids).toContain('vitest:' + styleTest);
		expect(ids.length).toBeGreaterThan(5);
	},
	wholeRepository
);

test(
	'other files do not pick the style test',
	() => {
		expect(picked('packages/relay/src/index.ts')).not.toContain('vitest:' + styleTest);
	},
	wholeRepository
);

test(
	'every folder the style test reads is covered',
	() => {
		const linked = new Set(graph(root, paths).get(styleTest));
		const inside = (path: string) => appStyleTokensConfig.roots.some((dir) => path.startsWith(dir));
		const read = paths.filter((path) => /\.(?:css|svelte)$/.test(path) && inside(path));
		expect(read.length).toBeGreaterThan(100);
		expect(read.filter((path) => !linked.has(path))).toEqual([]);
		expect(vitestJobs(paths).map((job) => job.testFile)).toContain(styleTest);
		expect(readFileSync(styleTest, 'utf8')).toContain('config.roots');
	},
	wholeRepository
);

test('a style file nobody uses stays unknown, so everything still runs', () => {
	const lonely = 'packages/hub/src/lonely.css';
	const imports = new Map([
		[styleTest, []],
		['packages/hub/src/a.ts', ['packages/hub/src/used.css']]
	]);
	linkStyleTest([lonely, 'packages/hub/src/used.css'], imports);
	expect(imports.get(styleTest)).toContain(lonely);
	expect([...usedFiles(imports)]).toEqual(['packages/hub/src/used.css']);
});
