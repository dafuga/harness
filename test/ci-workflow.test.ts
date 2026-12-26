import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

const verify = readFileSync('.github/workflows/harness-verify.yml', 'utf8');
const publish = readFileSync('.github/workflows/harness-evidence.yml', 'utf8');
const uses = (text: string) => [...text.matchAll(/uses:\s*(\S+)/g)].map((match) => match[1]);

test('every external action is pinned to a full commit hash', () => {
	const all = [...uses(verify), ...uses(publish)];
	expect(all.length).toBeGreaterThan(1);
	for (const action of all) expect(action).toMatch(/^[\w.-]+\/[\w./-]+@[0-9a-f]{40}$/);
});

test('code under test runs without write credentials', () => {
	expect(verify).toMatch(/^permissions:\n {2}contents: read\n/m);
	expect(verify).not.toMatch(/contents: write|pull_request_target|secrets\./);
	expect(verify).toContain('persist-credentials: false');
	expect(verify).toMatch(/push:\n\s+branches: \[main\]/);
	expect(verify).toContain('pull_request:');
	expect(verify).toContain('test units --commit');
	expect(verify).toMatch(/npm install --global bun@\d+\.\d+\.\d+/);
});

test('publication is a separate trusted workflow that never runs the tested code', () => {
	expect(publish).toMatch(/workflow_run:\n\s+workflows: \[Harness verify\]/);
	expect(publish).not.toMatch(/pull_request|verify run|bun run check|bun run build|bun test/);
	expect(publish).toMatch(/permissions:\n {2}contents: read\n/);
	expect(publish).not.toMatch(/checkout@|: write|run: bun/);
	for (const text of [
		'github.event.workflow_run.id',
		'github.event.workflow_run.head_sha',
		'harness-unit-results',
		'.head == $sha',
		'.trial == false',
		'.passed == true',
		'unique_by(.id)',
		'GITHUB_STEP_SUMMARY'
	])
		expect(publish).toContain(text);
});

test('no workflow establishes, approves or relaxes a budget', () => {
	for (const text of [verify, publish]) {
		expect(text).not.toMatch(
			/budget (establish|approve)|HARNESS_PROFILE_LABEL|--force|force-with-lease/
		);
	}
});

type Run = { event_name: string; sha: string; run_id: string; pr?: number; release?: boolean };
const concurrency = verify.match(/^concurrency:\n {2}group: (.+)\n {2}cancel-in-progress: (.+)$/m);
const evaluate = (text: string, run: Run): unknown => {
	const inner = text.replace(/^\$\{\{\s*|\s*\}\}$/g, '');
	const js = inner
		.replaceAll('github.event.pull_request.head.sha', 'sha')
		.replaceAll('github.event.pull_request.number', 'pr')
		.replace(/github\.(\w+)/g, '$1')
		.replaceAll('inputs.release', 'release')
		.replaceAll('==', '===');
	const format = (pattern: string, ...values: unknown[]) =>
		pattern.replace(/\{(\d)\}/g, (_, index) => String(values[Number(index)]));
	const scope = { pr: undefined, release: undefined, ...run };
	return new Function('format', ...Object.keys(scope), `return (${js});`)(
		format,
		...Object.values(scope)
	);
};
const outcome = (run: Run) => {
	if (!concurrency) throw new Error('concurrency block missing');
	const group = concurrency[1].replace(/\$\{\{.*?\}\}/g, (part) => String(evaluate(part, run)));
	return { group, cancel: evaluate(concurrency[2], run) === true || concurrency[2] === 'true' };
};
const pr = (sha: string): Run => ({ event_name: 'pull_request', sha, run_id: sha, pr: 7 });
const main = (sha: string): Run => ({ event_name: 'push', sha, run_id: sha });
const dispatch = (sha: string, release: boolean): Run => ({
	event_name: 'workflow_dispatch',
	sha,
	run_id: `run-${sha}`,
	release
});
const allGroups = (sha: string) =>
	[pr(sha), main(sha), dispatch(sha, true), dispatch(sha, false)].map((run) => outcome(run).group);

test('a new push to a pull request replaces its outdated run', () => {
	expect(outcome(pr('a1')).group).toBe(outcome(pr('b2')).group);
	expect(outcome(pr('b2')).cancel).toBe(true);
	expect(outcome({ ...pr('b2'), pr: 8 }).group).not.toBe(outcome(pr('b2')).group);
});

test('main shares one group that replaces a queued run but never cancels a running one', () => {
	expect(outcome(main('a1')).group).toBe(outcome(main('b2')).group);
	expect(outcome(main('b2')).cancel).toBe(false);
	expect(concurrency?.[0]).not.toMatch(/queue:/);
});

test('a release run stays per commit and no other commit cancels it', () => {
	const release = outcome(dispatch('a1', true));
	expect(release.cancel).toBe(false);
	expect(outcome(dispatch('b2', true)).group).not.toBe(release.group);
	expect(allGroups('b2')).not.toContain(release.group);
	expect(allGroups('a1').filter((group) => group === release.group)).toHaveLength(1);
});

test('another manual run never cancels a pull request, main or release run', () => {
	const manual = outcome(dispatch('a1', false));
	expect(manual.cancel).toBe(false);
	const others = [pr('a1'), main('a1'), dispatch('a1', true)].map((run) => outcome(run).group);
	expect(others).not.toContain(manual.group);
	expect(outcome({ ...dispatch('a1', false), run_id: 'other' }).group).not.toBe(manual.group);
});

const evidenceFilter = publish.match(/jq -se --arg sha "\$COMMIT" '([\s\S]+?)'/)?.[1];
const sha = 'a'.repeat(40);
const tree = 'b'.repeat(40);
const validateEvidence = (receipt: Record<string, unknown>) => {
	if (!evidenceFilter) throw new Error('evidence jq filter missing');
	try {
		execFileSync('jq', ['-se', '--arg', 'sha', sha, evidenceFilter], {
			input: JSON.stringify(receipt),
			stdio: ['pipe', 'pipe', 'pipe']
		});
		return true;
	} catch {
		return false;
	}
};

test('evidence validation accepts clean receipts and regression-gated known failures only', () => {
	const base = { head: sha, tree, trial: false, passed: true, cached: 0, total: 2 };
	const clean = { ...base, rows: [{ id: 'a' }, { id: 'b' }] };
	const known = {
		...base,
		gate: { passed: true, blocking: [], known: [{ id: 'b', reason: 'pre-existing' }] },
		rows: [{ id: 'a' }, { id: 'b', error: 'pre-existing' }]
	};
	expect(validateEvidence(clean)).toBe(true);
	expect(validateEvidence(known)).toBe(true);
	expect(validateEvidence({ ...base, rows: [{ id: 'a' }, { id: 'b', error: 'boom' }] })).toBe(
		false
	);
	expect(
		validateEvidence({
			...known,
			rows: [
				{ id: 'a', error: 'unlisted' },
				{ id: 'b', error: 'pre-existing' }
			]
		})
	).toBe(false);
	expect(
		validateEvidence({
			...known,
			gate: { passed: true, blocking: [{ id: 'b' }], known: [{ id: 'b' }] }
		})
	).toBe(false);
});
