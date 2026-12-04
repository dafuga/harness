import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect } from 'vitest';
import { runHarness } from './cli';
import { referenceProviders } from './design-reference-fixture';
import { designPage, seedOldScreen, seedSavedDesign } from './design-reference-run';
import type { DesignReview } from './design-save-fixture.types';
import type { TemporaryRepo } from './temporary.types';

/** Draw QuotaDialog in the saved style and commit its canvas: a drawing ready for its review. */
export async function drawnForReview(repo: TemporaryRepo) {
	await seedSavedDesign(repo);
	const content = await seedOldScreen(repo.root);
	const { result } = await designPage(repo.root, 'QuotaDialog', [...content, '--model', 'opus']);
	return { canvas: result.canvas as string, revision: commitCanvas(repo, result.canvas) };
}

/** Commit a drawn canvas the way a session does before `harness design attach`; its commit. */
export function commitCanvas({ git }: TemporaryRepo, canvas: string, subject = 'draw') {
	git('add', 'designs/' + canvas);
	git('commit', '-q', '-m', 'chore: ' + subject + ' ' + canvas);
	return git('rev-parse', 'HEAD');
}

/**
 * Make `tracker show` answer as an item does after `harness design attach` opened the review of
 * one canvas at one commit and somebody answered it. Daniel's exact Approve unless told otherwise.
 */
export async function seedReview(root: string, review: DesignReview) {
	const url = `https://github.com/dafuga/harness/tree/${review.revision}/designs/${review.canvas}`;
	const artifact = { links: [{ url }] };
	const version = createHash('sha256').update(JSON.stringify(artifact)).digest('hex').slice(0, 12);
	const record = {
		id: review.item ?? 'fixture-item',
		resolved: true,
		needs_daniel: false,
		answered_by: review.by ?? 'Daniel',
		answer: review.answer ?? 'Approve',
		question: `Review the design (${version})?`,
		attachments: [{ kind: 'design', url }],
		planning: { artifacts: { design: artifact } }
	};
	await referenceProviders(root);
	await writeFile(
		join(root, 'fixture-bin/tracker'),
		'#!/usr/bin/env bun\nconsole.log(' + JSON.stringify(JSON.stringify(record)) + ');\n',
		{ mode: 0o755 }
	);
}

/**
 * Run the save step, `harness design page <name>` with no drawing input. `session` is the tracker
 * item of the session that runs it; none by default, whatever session runs this test.
 */
export async function savePage(root: string, name: string, args: string[] = [], session = '') {
	const env = { ...(await referenceProviders(root)), TRACKER_ITEM_ID: session };
	const run = await runHarness(['design', 'page', name, '--json', ...args], root, false, env);
	const result = run.exitCode ? undefined : JSON.parse(run.stdout);
	return { code: run.exitCode, stderr: run.stderr, result };
}

/** The saved approved design of a page, or undefined while nothing is saved. */
export async function savedPage(root: string, name: string) {
	const text = await readFile(join(root, 'designs/pages', name + '.json'), 'utf8').catch(() => '');
	return text ? JSON.parse(text) : undefined;
}

/** What a save of QuotaDialog holds: the review's item and commit, each artboard by its blob. */
export function savedRecord({ git }: TemporaryRepo, revision: string) {
	const artboards = ['Desktop', 'Phone'].map((board) => {
		const path = `designs/quota-dialog/${board}.html`;
		return expect.objectContaining({ path, blob: git('rev-parse', revision + ':' + path) });
	});
	return {
		page: 'QuotaDialog',
		decision: 'approved',
		approvalItem: 'fixture-item',
		revision,
		artboards
	};
}
