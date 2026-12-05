import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { fixBuildJudge } from '../../../src/commands/development-tooling/build-command/buildJudge';
import { judgeFix } from '../../../src/commands/development-tooling/build-command/judge-host/judgeFixEntry';
import type { BuildRows } from '../../../src/commands/development-tooling/build-command/buildPartRows.types';
import { judgeVerdict } from '../../../src/commands/development-tooling/build-command/buildJudge';
import { partTesterEntry } from '../../../src/commands/development-tooling/build-command/part-tester/partTesterHash';
import type { PartReport } from '../../../src/commands/development-tooling/build-command/part-tester/partTester.types';
import { createTempDirectory } from '../../support/temporary';
import {
	elsewhere,
	generatedKitConfig,
	handedEnv,
	judgingHost,
	judgingProject
} from './judgeHostFixture';
import { approveRealReplica } from './partReplicaFixture';
import { fixRealRows, itemRowPlan, partTesterWorkspace, realPlanFolder } from './partTesterFixture';

const rows = `${realPlanFolder}/part-rows.json`;
const target = 'packages/hub/src/components/shared-primitives/ShownItemRow.svelte';
let workspace: Awaited<ReturnType<typeof partTesterWorkspace>>;
let standIn: string;
let out: string;

/** The part check exactly as a task runs it: its argv, in the task's folder, on another computer. */
const check = (stem: string, env = handedEnv(standIn)) => {
	const argv = ['--part', 'Item row', '--target', target, '--rows', rows, '--kind', 'section'];
	return spawnSync('bun', ['run', partTesterEntry, ...argv, '--out', out, '--stem', stem], {
		...{ cwd: workspace.root, env, encoding: 'utf8', timeout: 220_000 }
	});
};
const report = (stem: string) =>
	JSON.parse(readFileSync(join(out, `${stem}.json`), 'utf8')) as PartReport;
const git = (...args: string[]) =>
	String(execFileSync('git', args, { cwd: workspace.root, encoding: 'utf8' })).trim();
const leftOnHost = () => [
	...readdirSync(join(standIn, 'runs')),
	...String(
		execFileSync('git', ['for-each-ref', 'refs/harness'], { cwd: join(standIn, 'repo.git') })
	)
		.split('\n')
		.filter(Boolean)
];

beforeAll(async () => {
	workspace = await partTesterWorkspace();
	standIn = await createTempDirectory('judge-stand-in-');
	out = join(workspace.root, '.cache/out');
	judgingProject(workspace.root);
	generatedKitConfig(workspace.root, target);
});
afterAll(() => workspace?.remove());

describe('a run started off dcnuc3', () => {
	test('fixes its judge on dcnuc3: the rows come back committed, measured there', async () => {
		await approveRealReplica(workspace.root);
		const judge = await fixBuildJudge(workspace.root, itemRowPlan(), handedEnv(standIn));
		expect(judge?.notes).toContain(`judge fixed on dcnuc3, handed over from ${elsewhere}`);
		expect(judge?.out).toBe(
			join(workspace.root, '.cache/harness/part-tester/HubListDetailPage/run-fixture')
		);
		const fixed = JSON.parse(readFileSync(join(workspace.root, rows), 'utf8')) as BuildRows;
		expect(fixed).toMatchObject({ captured: { computer: judgingHost, from: elsewhere } });
		expect(git('log', '-1', '--format=%s', '--', rows)).toBe(
			'chore: fix the part rows of HubListDetailPage'
		);
		expect(git('status', '--porcelain', '--', rows, `${realPlanFolder}/part-facts`)).toBe('');
		expect(leftOnHost()).toEqual([]);
	}, 240_000);

	test('hands the judging of a part to dcnuc3 and records dcnuc3 captures', async () => {
		fixRealRows(workspace.root);
		const before = [git('rev-parse', 'HEAD'), git('status', '--porcelain')];
		const ran = check('handed');
		expect(ran.stdout).toContain(`Judged on dcnuc3, handed over from ${elsewhere}.`);
		expect(ran.stdout).toContain('PART TESTER PASS: Item row (5 rows)');
		expect(ran.status).toBe(0);
		const seen = report('handed');
		expect(seen.captured).toEqual({ computer: judgingHost, from: elsewhere, mock: true });
		expect(seen.screenshots).toHaveLength(3);
		expect(seen.screenshots.every((path) => path.startsWith(out) && existsSync(path))).toBe(true);
		const judge = { rows, hash: '', out };
		const part = { component: 'handed', image: 'handed.png' };
		expect(await judgeVerdict(judge, part as never)).toBe(
			`5 rows seen (MOCK captured on dcnuc3, handed over from ${elsewhere})`
		);
		expect([git('rev-parse', 'HEAD'), git('status', '--porcelain')]).toEqual(before);
		expect(leftOnHost()).toEqual([]);
	}, 240_000);

	test("judges the worker's uncommitted file there, and its fail comes back as one", () => {
		const source = readFileSync(join(workspace.root, target), 'utf8');
		writeFileSync(join(workspace.root, target), '<p>not the planned row</p>\n');
		const ran = check('changed');
		writeFileSync(join(workspace.root, target), source);
		expect(ran.stdout).toContain('PART TESTER FAIL: Item row');
		expect(ran.status).toBe(1);
		expect(report('changed')).toMatchObject({ verdict: 'fail', captured: { computer: 'dcnuc3' } });
	}, 240_000);
});

describe('what the judging host is asked and cannot do', () => {
	test('answers a project without the tester as one made here would: no judge, no files', async () => {
		const request = join(standIn, 'request.json');
		writeFileSync(request, JSON.stringify({ plan: itemRowPlan(), scope: {} }));
		const bare = await createTempDirectory('judge-bare-');
		const run = (...args: string[]) => execFileSync('git', args, { cwd: bare, stdio: 'pipe' });
		run('init', '-q');
		run(
			'-c',
			'user.name=Bare',
			'-c',
			'user.email=b@example.invalid',
			'commit',
			'-qm',
			'x',
			'--allow-empty'
		);
		const before = process.cwd();
		process.chdir(bare);
		await judgeFix([request, standIn]).finally(() => process.chdir(before));
		expect(JSON.parse(readFileSync(join(standIn, 'answer.json'), 'utf8'))).toEqual({ files: [] });
	}, 240_000);

	test('judges nothing itself when dcnuc3 cannot be reached', () => {
		const broken = join(standIn, 'not-a-folder');
		writeFileSync(broken, '');
		const ran = check('unreached', handedEnv(broken));
		expect(ran.stdout).toMatch(
			/PART TESTER FAIL: Pictures are judged only on dcnuc3, and reaching it failed\. This is a host fault/
		);
		expect(ran.status).toBe(1);
		expect(existsSync(join(out, 'unreached.json'))).toBe(false);
	}, 240_000);
});
