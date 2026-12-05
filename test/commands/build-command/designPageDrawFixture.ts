import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { resolveTrackerBuildDesignDecision } from '../../../src/commands/development-tooling/build-design-input/resolveTrackerBuildDesignDecision';
import { runHarness } from '../../support/cli';
import { paidCliSpies } from '../../support/paidCliSpies';
import type { TemporaryRepo } from '../../support/temporary.types';
import type { DrawRun, TrackerCalls } from './designPageDrawFixture.types';

/** `harness design page <name> --mock --json` with every paid model CLI replaced by a spy. */
export async function mockDraw(root: string, args: string[], scenario = 'success') {
	const spies = await paidCliSpies(root);
	const env = {
		PATH: spies.path,
		HARNESS_ANALYTICS_DISABLED: '1',
		HARNESS_BUILD_MOCK_SCENARIO: scenario
	};
	const result = await runHarness(
		['design', 'page', ...args, '--mock', '--json'],
		root,
		false,
		env
	);
	if (!result.stdout.trim().startsWith('{')) throw new Error(result.stdout + result.stderr);
	return { ...result, receipt: JSON.parse(result.stdout) as DrawRun, paid: await spies.paid() };
}

export const commands = (calls: TrackerCalls, name: string) =>
	calls.filter((args) => args[0] === name);

/** A PNG's size is in its header: bytes 16-23. */
export function pngSize(path: string) {
	const bytes = readFileSync(path);
	return bytes.readUInt32BE(16) + 'x' + bytes.readUInt32BE(20);
}

/** What the approval reader decides once Daniel answers Approve to the asked review. */
export function approvedBy(run: Pick<DrawRun, 'review'>) {
	const review = run.review!;
	return resolveTrackerBuildDesignDecision(review.item, () => ({
		id: review.item,
		resolved: true,
		needs_daniel: false,
		answered_by: 'Daniel',
		answer: 'Approve',
		question: review.question,
		project: 'harness',
		attachments: [{ kind: 'design', url: review.design }],
		planning: { artifacts: { design: review.artifact } }
	}));
}

const board = (size: string, text: string) =>
	`<!doctype html><meta name="artboard-size" content="${size}"><style>:root{--bg:#fff;--ink:#111}` +
	`:root[data-theme="dark"]{--bg:#111;--ink:#eee}body{margin:0;background:var(--bg);color:var(--ink)}` +
	`</style><h1>${text}</h1><p>The approved pilot screen with its list of saved reminders.</p>`;

/** A project whose page already has a saved, approved desktop and phone design. */
export async function approvedPage({ root, git }: TemporaryRepo) {
	const folder = join(root, 'designs/pilot-approved');
	await mkdir(folder, { recursive: true });
	await writeFile(join(folder, 'Desktop.html'), board('1440x900', 'Approved desktop'));
	await writeFile(join(folder, 'Phone.html'), board('390x1000', 'Approved phone'));
	git('add', 'designs');
	git('commit', '-qm', 'approved boards');
	const revision = git('rev-parse', 'HEAD');
	const artboards = ['Desktop', 'Phone'].map((name) => {
		const path = `designs/pilot-approved/${name}.html`;
		return { name, path, blob: git('rev-parse', 'HEAD:' + path) };
	});
	const manifest = { version: 1, page: 'Pilot', decision: 'approved', approvalItem: 'old1' };
	await mkdir(join(root, 'designs/pages'), { recursive: true });
	await writeFile(
		join(root, 'designs/pages/Pilot.json'),
		JSON.stringify({ ...manifest, revision, artboards, library: [] })
	);
	git('add', 'designs');
	git('commit', '-qm', 'approved manifest');
}

/** A checkout whose origin reads as GitHub but pushes into a bare repository beside it. */
export async function pushableRepo({ root, git }: TemporaryRepo, bare: string) {
	execFileSync('git', ['init', '-q', '--bare', bare]);
	await writeFile(join(root, '.gitignore'), 'output/\n');
	git('add', '.gitignore');
	git('commit', '-qm', 'fixture');
	git('remote', 'add', 'origin', 'https://github.com/dafuga/harness.git');
	git('config', 'remote.origin.pushurl', bare);
	git('push', '-q', 'origin', 'main');
	return (...args: string[]) =>
		execFileSync('git', ['--git-dir', bare, ...args], { encoding: 'utf8' }).trim();
}
