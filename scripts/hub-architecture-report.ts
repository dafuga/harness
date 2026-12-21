// Prints the LOGIC and UI lists for the Hub apps without failing: `bun scripts/hub-architecture-report.ts`.
import { hubArchitectureReport } from '../src/audit/development-tooling/hubArchitectureCheck';
import { readHubSources } from '../src/audit/development-tooling/hubArchitectureSources';

const report = hubArchitectureReport(readHubSources(process.cwd()));
console.log(`Reachable files: ${report.reached}`);
for (const [label, list] of [
	['LOGIC', report.logic],
	['UI', report.ui]
] as const) {
	console.log(`\n${label} (${list.length})`);
	for (const path of list) console.log(path);
}
