/** Runs under Bun, the Tracker release runtime: reads managed Claude usage transcripts and prints the counts. */
import { trackerManagedClaudeUsage } from '../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerManagedClaudeUsage';

const { projects, run } = JSON.parse(process.argv[2] ?? '{}');
const readUsage = trackerManagedClaudeUsage(projects);
console.log(JSON.stringify(await readUsage(run, AbortSignal.timeout(10_000))));
