import { appendFileSync } from 'node:fs';

/** Writes each test file's result as it finishes, so a hung file cannot take the others with it. */
export default class FinishedFiles {
	onTestModuleEnd(module) {
		const tests = [...module.children.allTests()].map((test) => ({
			title: test.name,
			status: test.result().state
		}));
		const row = {
			name: module.moduleId,
			status: module.state(),
			startTime: 0,
			endTime: Math.round(module.diagnostic().duration),
			assertionResults: tests
		};
		appendFileSync(process.env.HARNESS_FINISHED_FILES, JSON.stringify(row) + '\n');
	}
}
