import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { planReviewQuestion } from '../../../src/commands/development-tooling/build-command/planReviewRecord';
import { answerOp, draftOp, releaseOp, reviewItem, trackerHistoryDb } from './planApprovalFixture';

export const item = 'zv81my49pj';

/**
 * The tracker a live build asks: the item is there, the plan review holds the answer in
 * plan-review.json beside it, and every note fails, as an outage would. Beside a tracker
 * database the note lands, and its write leaves that database unreadable for the next read.
 */
const tracker = `#!/usr/bin/env node
const fs = require('node:fs');
const [action, id] = process.argv.slice(2);
const db = __dirname + '/tracker.db';
if (action === 'note' && fs.existsSync(db)) {
	fs.renameSync(db, db + '.written');
	fs.writeFileSync(db, 'a write in progress '.repeat(400));
} else if (action !== 'show') process.exit(action === 'note' ? 1 : 2);
else if (id === '${reviewItem}')
	console.log(fs.readFileSync(__dirname + '/plan-review.json', 'utf8'));
else console.log(JSON.stringify({ id: '${item}', title: 'Build the Lists page', project: 'harness' }));
`;

/**
 * Put the tracker in `<root>/bin`, with this computer's tracker node as the gate finds it in
 * `bin/tracker.json`. Its database is absent until a test makes one.
 */
export function installTracker(root: string) {
	const at = (name: string) => join(root, 'bin', name);
	const files = {
		database: at('tracker.db'),
		legacyFenceFile: at('fence'),
		syncSecretFile: at('key')
	};
	const node = { version: 1, node: 'fixture', role: 'spoke', apiPort: 7700, ...files };
	const config = { ...node, upstream: { url: 'http://127.0.0.1:1' } };
	writeFileSync(at('tracker'), tracker, { mode: 0o755 });
	writeFileSync(at('tracker.json'), JSON.stringify(config), { mode: 0o600 });
}

/** The plan's review, pinned to the commit that holds the plan, and Daniel's answer to it. */
export function reviewPlan(root: string, git: (...args: string[]) => string, answer: string) {
	const folder = 'output/build-plans/HubListsPage/run-test';
	const commit = git('rev-parse', 'HEAD');
	const question = planReviewQuestion(commit, null);
	const review = { schemaVersion: 1, item: reviewItem, question, commit, marks: null };
	writeFileSync(join(root, folder, 'review.json'), JSON.stringify(review));
	const record = { id: reviewItem, project: 'harness', resolved: true, needs_daniel: false };
	const answered = { ...record, answered_by: 'Daniel', answer, question };
	writeFileSync(join(root, 'bin/plan-review.json'), JSON.stringify(answered));
	git('add', 'output');
	git('commit', '-qm', 'chore: plan review');
}

/**
 * The review as Chief of Staff released it: reworded, so only the local op history still names
 * the plan. Returns the tracker database that holds this history.
 */
export function releaseReview(root: string, reworded = 'Approve the Lists plan?') {
	const shown = JSON.parse(readFileSync(join(root, 'bin/plan-review.json'), 'utf8'));
	const released = JSON.stringify({ ...shown, question: reworded });
	writeFileSync(join(root, 'bin/plan-review.json'), released);
	const ops = [draftOp(shown.question), releaseOp(reworded), answerOp()];
	return trackerHistoryDb(join(root, 'bin'), ops);
}
