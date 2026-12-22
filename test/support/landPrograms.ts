/** Prints the engine's receipt for the units it is given. */
export const engine = `import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
const args = process.argv.slice(2);
const units = JSON.parse(readFileSync(args[args.indexOf('--units-file') + 1], 'utf8'));
const head = execFileSync('/usr/bin/git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const against = args[args.indexOf('--against') + 1];
appendFileSync(process.env.FIXTURE_ROOT + '/runs.jsonl', JSON.stringify({ head, against, units }) + '\\n');
const failing = existsSync(process.env.FIXTURE_ROOT + '/fail');
const rows = units.map((id) => ({ id, ...(failing ? { error: 'expected 2' } : {}) }));
console.log(JSON.stringify({ head, elapsedMs: 5, rows, reused: [], gate: { baseline: [] } }));
process.exit(failing ? 1 : 0);
`;

/** GitHub's command line, over pulls.json and the fixture's own git repository. */
export const gh = `#!/usr/bin/env node
const { execFileSync } = require('node:child_process');
const { readFileSync, writeFileSync } = require('node:fs');
const root = process.env.FIXTURE_ROOT;
const file = root + '/pulls.json';
const pulls = JSON.parse(readFileSync(file, 'utf8'));
const args = process.argv.slice(2);
const after = (name) => args[args.indexOf(name) + 1];
const git = (dir, ...rest) => execFileSync('/usr/bin/git', ['-C', root + '/' + dir, ...rest], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
const head = (pull) => git('origin.git', 'rev-parse', 'refs/heads/' + pull.branch);
if (args[0] === 'api') {
	const pull = pulls[/pulls\\/(\\d+)/.exec(args.join(' '))[1]];
	console.log(pull.files.join('\\n'));
} else if (args[1] === 'list') {
	const merged = Object.entries(pulls).filter(([, p]) => p.merged && p.base === after('--base'));
	console.log(JSON.stringify(merged.map(([n, p]) => ({ number: Number(n), title: 'PR ' + n, mergeCommit: { oid: p.merged } }))));
} else if (args[1] === 'view') {
	const pull = pulls[args[2]];
	// The merge commit appears one read after the merge, as it can on GitHub.
	const named = pull.merged && pull.read;
	if (pull.merged) { pull.read = true; writeFileSync(file, JSON.stringify(pulls)); }
	console.log(JSON.stringify({ number: Number(args[2]), title: 'PR ' + args[2], state: pull.merged ? 'MERGED' : 'OPEN', isDraft: false, isCrossRepository: false, baseRefName: pull.base, headRefName: pull.branch, headRefOid: head(pull), mergeCommit: named ? { oid: pull.merged } : null }));
} else {
	const pull = pulls[args[2]];
	if (after('--match-head-commit') !== head(pull)) { console.error('head branch was modified'); process.exit(1); }
	git('publisher', 'fetch', 'origin');
	git('publisher', 'checkout', '-q', '--detach', 'origin/' + pull.base);
	git('publisher', 'merge', '--squash', 'origin/' + pull.branch);
	git('publisher', 'commit', '-qm', 'squash ' + args[2]);
	git('publisher', 'push', 'origin', 'HEAD:refs/heads/' + pull.base);
	pull.merged = git('publisher', 'rev-parse', 'HEAD');
	writeFileSync(file, JSON.stringify(pulls));
}
`;
