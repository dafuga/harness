import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import {
	refineLand,
	refineOpenPull
} from '../src/commands/development-tooling/factory-command/UIRefineFactory/refinePublish';
import { liveActionShape } from '../src/commands/development-tooling/factory-command/factoryActionShapes';
import { EXTENDED_HANDLERS } from '../src/commands/development-tooling/factory-command/factoryRunAdapterRegistry';
import receipt from '../output/built-factories/UIRefineFactory/receipt.json' with { type: 'json' };
import design from '../designs/factories/UIRefineFactory/factory.json' with { type: 'json' };

const landing = vi.hoisted(() => vi.fn());
vi.mock('../src/commands/development-tooling/factory-command/LandFactory/landFactoryRun', () => ({
	runLandFactory: landing
}));

let root = '';
// A GitHub that remembers one pull request in a file.
const gh = `#!/bin/sh
echo "$*" >> "$FAKE/calls"
case "$1 $2" in
	"pr list") cat "$FAKE/pull" 2>/dev/null || echo '[]' ;;
	"pr create") test -n "$REFUSE" && exit 1
		draft=false; case "$*" in *--draft*) draft=true ;; esac
		echo '[{"number":7,"url":"https://example.test/pull/7","isDraft":'$draft'}]' > "$FAKE/pull" ;;
	"pr ready") draft=false; case "$*" in *--undo*) draft=true ;; esac
		echo '[{"number":7,"url":"https://example.test/pull/7","isDraft":'$draft'}]' > "$FAKE/pull" ;;
esac
`;
const request = { branch: 'build/a1', baseBranch: 'main', title: 'fix: refine', body: 'Scores' };
const calls = () => readFileSync(join(root, 'calls'), 'utf8').trim().split('\n');

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'refine-publish-'));
	writeFileSync(join(root, 'gh'), gh);
	chmodSync(join(root, 'gh'), 0o755);
	vi.stubEnv('PATH', root + delimiter + process.env.PATH);
	vi.stubEnv('FAKE', root);
});
afterEach(() => {
	vi.unstubAllEnvs();
	rmSync(root, { recursive: true, force: true });
});

test('a page for review gets a draft, and the same pull request opens once it may land', async () => {
	const pull = { number: 7, url: 'https://example.test/pull/7' };
	expect(await refineOpenPull(root, { ...request, draft: true })).toEqual({ ...pull, draft: true });
	expect(calls()[1]).toBe(
		'pr create --head build/a1 --base main --title fix: refine --body Scores --draft'
	);
	expect(await refineOpenPull(root, { ...request, draft: false })).toEqual({
		...pull,
		draft: false
	});
	expect(calls().filter((call) => call.startsWith('pr create'))).toHaveLength(1);
	expect(await refineOpenPull(root, { ...request, draft: true })).toEqual({ ...pull, draft: true });
	expect(calls().filter((call) => call.startsWith('pr ready'))).toEqual([
		'pr ready 7',
		'pr ready 7 --undo'
	]);
});

test('a refused pull request and a branch outside build/ are errors', async () => {
	vi.stubEnv('REFUSE', '1');
	await expect(refineOpenPull(root, { ...request, draft: false })).rejects.toThrow();
	await expect(
		refineOpenPull(root, { ...request, branch: 'main', draft: false })
	).rejects.toThrow();
});

test('landing sends the refined parts as targets and keeps the answer', async () => {
	landing.mockResolvedValueOnce({
		status: 'blocked',
		mergeCommit: null,
		note: 'below',
		attempts: 1,
		steps: {}
	});
	expect(await refineLand(root, { pr: 7, targets: ['PlansPage'], item: 'a1' })).toEqual({
		status: 'blocked',
		mergeCommit: null,
		note: 'below'
	});
	expect(landing).toHaveBeenCalledWith({
		mode: 'direct',
		pr: '7',
		targets: ['PlansPage'],
		item: 'a1',
		root
	});
	await expect(refineLand(root, { pr: 7, targets: [] })).rejects.toThrow();
	expect(landing).toHaveBeenCalledTimes(1);
});

const built = new Set(receipt.steps.map((step) => step.stepId));

test('only prepare may reference the proposed code-writing steps', () => {
	const proposed = design.steps.filter((step) => !built.has(step.id));
	expect(proposed.map(({ id, outsideActions }) => [id, outsideActions ?? []])).toEqual([
		['find-differences', ['unit-engine:inspect']],
		['write-missing-code', []],
		['apply-code', ['part-files:read', 'part-files:commit']]
	]);
	const pending = design.flows.flatMap(({ name, steps }) =>
		steps.filter((id) => !built.has(id)).map((id) => [name, id])
	);
	expect(pending).toEqual(proposed.map(({ id }) => ['prepare', id]));
});

test('every built outside action has a live handler and a known shape', () => {
	const steps = design.steps.filter((step) => built.has(step.id));
	expect(new Set(steps.map((step) => step.id))).toEqual(built);
	const actions = [...new Set(steps.flatMap((step) => step.outsideActions ?? []))];
	expect(actions.filter((action) => !liveActionShape(action))).toEqual([]);
	const own = actions.filter((action) => action !== 'tracker:note');
	expect(own.filter((action) => !Object.hasOwn(EXTENDED_HANDLERS, action))).toEqual([]);
});
