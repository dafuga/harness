// @harness-uid u_tpd3tuvi5l
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { builtPages } from './UIBuildFactory.workflow';
import { outputFor } from './DesignFactory.layout';

function cli(...args: string[]) {
	const text = execFileSync('bun', ['src/cli/index.ts', ...args], {
		env: { ...process.env, HARNESS_ANALYTICS_DISABLED: '1' },
		encoding: 'utf8',
		stdio: ['ignore', 'pipe', 'inherit']
	});
	return JSON.parse(text);
}
for (const page of ['Plans', 'ReleaseReviews']) {
	const html = outputFor(page) + '/design.html';
	const original = readFileSync(html);
	const result = cli('plan', 'compose', page, '--json');
	const saved = JSON.parse(readFileSync(result.file, 'utf8'));
	assert.equal(saved.page, page);
	assert(saved.layout.config.name);
	if (page === 'Plans') {
		assert.equal(saved.factory, null);
		assert.equal(saved.workspace.permissions.read, 'owner');
		assert.equal(saved.data.query.select.length, 15);
	} else assert.deepEqual(saved.outbound, []);
	const built = cli('build', 'compose', page, '--json');
	assert.equal(built.file, outputFor(page) + '/built.html');
	assert.deepEqual(readFileSync(html), original);
	assert(builtPages().includes(page));
	const test = cli('test', page, ...(page === 'Plans' ? ['--database', 'both'] : []));
	assert.equal(test.browser, 'passed');
	if (page === 'Plans') {
		assert.equal(test.factoryTests.total, 4);
		assert.equal(test.factoryTests.passed, true);
		const report = JSON.parse(readFileSync(test.factoryTests.report, 'utf8'));
		assert.equal(report.results.length, 4);
		assert(report.results.every((result: { passed: boolean }) => result.passed));
		console.log('Four action scenarios passed in the CLI');
	} else assert(!test.factoryTests);
	console.log(page, test.databaseChecks ?? 'Local page browser passed.');
}
