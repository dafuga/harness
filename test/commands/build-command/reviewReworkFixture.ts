import { createHash } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect } from 'vitest';
import { mockDesignTracker } from '../../../src/commands/development-tooling/build-command/designDrawMock';
import { runHarness } from '../../support/cli';
import { artboard, seedArtboard, seedApproval } from '../../support/build-plan-fixture';
import type { TemporaryRepo } from '../../support/temporary.types';

/** Stateful offline tracker supporting design review post + Daniel answer in-process. */
export function designReviewTracker() {
	const base = mockDesignTracker();
	const call = (args: string[], okCodes?: number[]) => base.call(args, okCodes);
	const answer = (id: string, text: string, by = 'Daniel') =>
		base.call(['answer', id, text, '--by', by]);
	return { call, answer };
}

function fakeTrackerSource(stateFile: string) {
	return `#!/usr/bin/env bun
import { readFileSync, writeFileSync } from 'node:fs';
const statePath = ${JSON.stringify(stateFile)};
const state = JSON.parse(readFileSync(statePath, 'utf8'));
const [cmd, arg1, arg2] = process.argv.slice(2);
if (cmd === 'check') {
	const open = Object.values(state.items).filter((i) => i.title === arg1).map((i) => ({ id: i.id, title: i.title }));
	console.log(JSON.stringify({ open, ignored: [] }));
} else if (cmd === 'add') {
	state.items.planrev1 = { id: 'planrev1', title: arg1, project: 'harness', resolved: false, needs_daniel: false };
	writeFileSync(statePath, JSON.stringify(state, null, 2));
	console.log(JSON.stringify(state.items.planrev1));
} else if (cmd === 'flag') {
	const cur = state.items[arg1] ?? { id: arg1, project: 'harness' };
	state.items[arg1] = { ...cur, question: arg2, needs_daniel: true, resolved: false, answer: null, answered_by: null };
	writeFileSync(statePath, JSON.stringify(state, null, 2));
	console.log('{}');
} else if (cmd === 'show') {
	console.log(JSON.stringify(state.items[arg1] ?? {}));
} else {
	console.log('{}');
}
`;
}

/** Stateful `tracker` + `claude` bin scripts in `root/fixture-bin` for CLI plan rework tests ($0). */
export async function installPlanReviewBins(
	root: string,
	designRevision: string,
	artboardBlob: string
) {
	const dir = join(root, 'fixture-bin');
	await mkdir(dir, { recursive: true });
	const stateFile = join(dir, 'tracker-state.json');
	const url = `https://github.com/dafuga/harness/tree/${designRevision}/designs/example`;
	const artifact = { links: [{ url }] };
	const hash = createHash('sha256').update(JSON.stringify(artifact)).digest('hex').slice(0, 12);
	const fixture = {
		id: 'fixture',
		title: 'Approve ExamplePage',
		project: 'harness',
		resolved: true,
		needs_daniel: false,
		answered_by: 'Daniel',
		answer: 'Approve',
		question: `Review the design (${hash})?`,
		attachments: [{ kind: 'design', url }],
		planning: { artifacts: { design: artifact } }
	};
	await writeFile(stateFile, JSON.stringify({ items: { fixture } }, null, 2));
	const env = await seedApproval(root, designRevision, artboardBlob);
	await writeFile(join(dir, 'tracker'), fakeTrackerSource(stateFile), { mode: 0o755 });
	return { env, stateFile };
}

export async function seedApprovedPlanPage(repository: TemporaryRepo) {
	const { root, git } = repository;
	await seedArtboard(root);
	git('add', '.');
	git('commit', '-qm', 'design canvas');
	const revision = git('rev-parse', 'HEAD');
	const blob = git('rev-parse', 'HEAD:' + artboard);
	const { env, stateFile } = await installPlanReviewBins(root, revision, blob);
	git('add', 'specification');
	git('commit', '-qm', 'approved design request');
	const saved = await runHarness(['design', 'page', 'ExamplePage'], root, true, env);
	expect(saved.stdout).toContain('designs/pages/ExamplePage.json');
	await rm(join(root, 'specification'), { recursive: true });
	git('add', '-A', 'designs', 'specification');
	git('commit', '-qm', 'saved design manifest');
	return { env, stateFile };
}
