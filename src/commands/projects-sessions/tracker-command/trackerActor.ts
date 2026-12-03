// @harness-uid u_r7qgepnoax
import { execFileSync } from 'node:child_process';
import { userInfo } from 'node:os';

const humanDecisions = ['park', 'move-on', 'reject', 'release', 'inform', 'read'];
const askRoutes = [
	'add',
	'plan',
	'goal',
	'update',
	'flag',
	'block',
	'done',
	'answer',
	'resolve',
	'unflag',
	'unblock',
	'review'
];
/** Item edits the Chief of Staff pane signs itself, so they never come back for its own review. */
const chiefPaneEdits = ['block', 'update'];

function runActor(node: string): string | undefined {
	const run = process.env.TRACKER_RUN_ID;
	return run && /^[1-9][0-9]{0,15}$/.test(run) ? `tracker-run-${run}@${node}` : undefined;
}

/** The name one command is made in. A tracker run always speaks for itself on ask routes. */
export function trackerActor(
	command: string,
	by: string | boolean | undefined,
	node: string
): string {
	const routesAsk = askRoutes.includes(command);
	const runName = (humanDecisions.includes(command) || routesAsk) && runActor(node);
	if (runName) return runName;
	const claimed = [by, process.env.TRACKER_AS].find(Boolean);
	if (claimed) return String(claimed);
	if (chiefPaneEdits.includes(command) && isTrackerCosPane()) return 'Chief of Staff';
	return `${routesAsk && !process.stdin.isTTY ? 'tracker-local' : userInfo().username}@${node}`;
}

/** Chief of Staff runs in the tmux session of this name. */
const chiefSession = 'cos';

/** Whether this command was typed in the Chief of Staff pane. */
function isTrackerCosPane(pane = process.env.TMUX_PANE): boolean {
	if (!pane || !/^%\d+$/.test(pane)) return false;
	try {
		const name = execFileSync('tmux', ['display-message', '-p', '-t', pane, '#{session_name}'], {
			encoding: 'utf8',
			stdio: ['ignore', 'pipe', 'ignore'],
			timeout: 2000
		});
		return name.trim() === chiefSession;
	} catch {
		return false;
	}
}
