import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { savePageDesign } from '../../src/commands/development-tooling/build-command/pageDesignManifest';
import { runHarness } from './cli';
import { changeProviders, listsPaths } from './design-change-fixture';

export const chip = "Add a 'Due this week' filter chip above the lists";
export const removal = 'Remove the "Archive" button';
export const logged = async (root: string) =>
	(await readFile(join(root, 'fixture-bin/calls.log'), 'utf8').catch(() => ''))
		.split('\n')
		.filter(Boolean)
		.map((line) => JSON.parse(line));

/** Run `harness design page HubListsPage` against the fake provider. */
export async function changePage(root: string, args: string[], extra: Record<string, string> = {}) {
	const env = { ...(await changeProviders(root)), ...extra };
	const run = await runHarness(
		['design', 'page', 'HubListsPage', '--budget-usd', '1', '--json', ...args],
		root,
		true,
		env
	);
	return { result: JSON.parse(run.stdout), stderr: run.stderr, calls: await logged(root) };
}

/** Approve the canvas at HEAD the way a recorded tracker decision does. */
export const approve = (root: string, revision: string) =>
	savePageDesign(root, 'HubListsPage', {
		reviewedRevision: revision,
		canvas: 'lists',
		artboards: [{ path: listsPaths[0] }],
		decision: 'approved',
		item: 'change-item'
	} as unknown as Parameters<typeof savePageDesign>[2]);
