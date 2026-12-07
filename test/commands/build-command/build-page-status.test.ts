import { rmSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import type { PageStatus } from '../../../src/commands/development-tooling/build-command/page-status/pageStatus.types';
import { runHarness } from '../../support/cli';
import {
	branchCommit,
	plannedPage,
	publish,
	receipt,
	statusRepo,
	target,
	type Outcome,
	type StatusRepo
} from './pageStatusFixture';

const all = (page: string): Record<string, Outcome> => ({
	Pill: 'pass',
	'Title text': 'pass',
	Header: 'pass',
	[page]: 'pass'
});

let repo: StatusRepo;
let status: PageStatus;

async function run(...args: string[]) {
	const path = join(repo.root, 'bin') + delimiter + process.env.PATH;
	const env = { PATH: path, HARNESS_ANALYTICS_DISABLED: '1' };
	return runHarness(['build', 'status', '--mock', ...args], repo.root, true, env);
}

/** Four approved plans, one unreviewed, one unapproved design, and receipts of each. */
async function seed() {
	const alpha = await plannedPage(repo, 'AlphaPage', 'Approve');
	const beta = await plannedPage(repo, 'BetaPage', 'Approve');
	const squash = await plannedPage(repo, 'SquashPage', 'Approve');
	const loose = await plannedPage(repo, 'LoosePage', 'Approve');
	const gamma = await plannedPage(repo, 'GammaPage');
	repo.write('designs/pages/DeltaPage.json', JSON.stringify({ decision: 'pending' }));
	repo.git('add', 'designs');
	repo.git('commit', '-qm', 'chore: draft design');
	const page = (name: string, text: string) => ({ [target(name)]: text });
	const landed = branchCommit(repo, 'landed-alpha', page('AlphaPage', 'alpha'));
	repo.git('merge', '-q', '--ff-only', 'landed-alpha');
	const squashed = branchCommit(repo, 'landed-squash', page('SquashPage', 'squash'));
	const unmerged = branchCommit(repo, 'landed-loose', page('LoosePage', 'loose'));
	repo.write(target('SquashPage'), 'squash');
	repo.git('add', 'src');
	repo.git('commit', '-qm', 'chore: squash the page onto main');
	repo.git('push', '-q', 'origin', 'main', 'landed-squash', 'landed-loose');
	publish(
		repo,
		'alphaitem',
		receipt(repo, 'alphaitem', { plan: alpha, outcomes: all('AlphaPage'), landed: landed })
	);
	publish(
		repo,
		'squashitem',
		receipt(repo, 'squashitem', { plan: squash, outcomes: all('SquashPage'), landed: squashed })
	);
	publish(
		repo,
		'looseitem',
		receipt(repo, 'looseitem', { plan: loose, outcomes: all('LoosePage'), landed: unmerged })
	);
	publish(
		repo,
		'gammaitem',
		receipt(repo, 'gammaitem', { plan: gamma, outcomes: all('GammaPage') })
	);
	const mixed = { Pill: 'reused', 'Title text': 'fail', Header: 'infra' } as const;
	publish(repo, 'betaitem', receipt(repo, 'betaitem', { plan: beta, outcomes: mixed }));
	const old = { ...beta, folder: 'output/build-plans/BetaPage/run-old' };
	publish(repo, 'betaold', receipt(repo, 'betaold', { plan: old, outcomes: all('BetaPage') }));
	const stray = { ...gamma, name: 'EpsilonPage' };
	publish(repo, 'epsilonitem', receipt(repo, 'epsilonitem', { plan: stray, outcomes: {} }));
	publish(repo, 'brokenitem', '{ not json');
	publish(repo, 'copyitem', receipt(repo, 'betaitem', { plan: beta, outcomes: all('BetaPage') }));
	repo.git('push', '-q', 'origin', 'main:refs/heads/build/noreceipt');
	// A pass this computer never published: the view counts origin only.
	const local = receipt(repo, 'localitem', { plan: beta, outcomes: all('BetaPage') });
	branchCommit(repo, 'build/localitem', { 'build.json': JSON.stringify(local) });
}

beforeAll(async () => {
	repo = await statusRepo();
	await seed();
	status = JSON.parse((await run('--json')).stdout) as PageStatus;
}, 120_000);

afterAll(() => {
	for (const folder of [repo.root, repo.origin]) rmSync(folder, { recursive: true, force: true });
});

const row = (name: string) => status.pages.find((page) => page.name === name)!;
const counts = (...[total, pass, fail, reused, unbuilt]: number[]) => ({
	total,
	pass,
	fail,
	reused,
	unbuilt
});

describe('the build status of every page on origin', () => {
	test('lists each page of the designs and of the receipts, with its design and plan', () => {
		expect(status.pages.map((page) => [page.name, page.state])).toEqual([
			['AlphaPage', 'assembled'],
			['BetaPage', 'not assembled'],
			['DeltaPage', 'awaiting design'],
			['EpsilonPage', 'awaiting design'],
			['GammaPage', 'awaiting plan'],
			['LoosePage', 'not assembled'],
			['SquashPage', 'assembled']
		]);
		expect(row('GammaPage')).toMatchObject({ design: 'approved', plan: 'awaiting' });
		expect(row('GammaPage').reason).toMatch(/never sent for review/);
	});

	test('counts each part of the current plan once, by its best result on origin', () => {
		expect(row('AlphaPage').parts).toEqual(counts(4, 4, 0, 0, 0));
		// The infra failure is no coder fault; the older plan and the unpublished pass do not count.
		expect(row('BetaPage').parts).toEqual(counts(4, 0, 1, 1, 2));
		expect(row('BetaPage').otherPlanReceipts).toBe(1);
		// A page whose plan this checkout does not publish still shows that origin has a receipt.
		expect(row('EpsilonPage').otherPlanReceipts).toBe(1);
		expect(row('DeltaPage').parts).toBeUndefined();
	});

	test('assembled needs every part and the page merged on origin main', () => {
		expect(row('LoosePage').parts).toEqual(counts(4, 4, 0, 0, 0));
		expect(row('LoosePage').reason).toMatch(/not merged on origin main/);
		expect(row('BetaPage').reason).toMatch(/3 of 4 parts/);
	});

	test('measures assembled pages out of those with an approved design and plan', () => {
		expect(status.measure).toEqual({
			assembled: 2,
			approved: 4,
			awaitingDesign: 2,
			awaitingPlan: 1
		});
	});
});

describe('the build status view as a command', () => {
	test('names every build branch whose receipt it could not count', () => {
		expect(status.origin).toMatchObject({ branches: 10, receipts: 7 });
		expect(status.skipped.map((skip) => skip.branch)).toEqual([
			'build/brokenitem',
			'build/copyitem'
		]);
		expect(status.skipped[1].reason).toMatch(/receipt of betaitem/);
	});

	test('prints the measure, one line a page and the skipped branches', async () => {
		const { stdout } = await run();
		expect(stdout).toContain(
			'Pages fully assembled: 2 of 4 with an approved design and plan (2 awaiting design, 1 awaiting plan).'
		);
		expect(stdout).toMatch(/BetaPage\s+approved\s+approved\s+0\s+1\s+1\s+2\s+4\s+no/);
		expect(stdout).toMatch(/DeltaPage\s+awaiting\s+awaiting\s+-\s+-\s+-\s+-\s+-\s+no/);
		expect(stdout).toContain('build/brokenitem');
	}, 120_000);

	test('fails instead of counting when origin cannot be read', async () => {
		repo.git('remote', 'set-url', 'origin', join(repo.root, 'nowhere'));
		const path = join(repo.root, 'bin') + delimiter + process.env.PATH;
		const failed = await runHarness(['build', 'status', '--mock'], repo.root, false, {
			PATH: path,
			HARNESS_ANALYTICS_DISABLED: '1'
		});
		repo.git('remote', 'set-url', 'origin', repo.origin);
		expect(failed.exitCode).not.toBe(0);
		expect(failed.stderr).toMatch(/could not read origin/);
	}, 120_000);
});
