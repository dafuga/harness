// @harness-uid u_kw7hf3onif
import { runDomainFactory } from '../src/commands/development-tooling/factory-command/domainFactoryRunner';

/**
 * Repeatable domain-factory runner. Dry run lists commands; --execute runs
 * design, design approval and planning only. Wait for forwarding before any build.
 */
async function main(): Promise<void> {
	const args = process.argv.slice(2);
	const domain = args.find((arg) => !arg.startsWith('--')) ?? 'Tasks';
	const execute = args.includes('--execute');
	const receipt = await runDomainFactory(domain, {
		root: process.cwd(),
		execute,
		onProgress: (line) => console.log(line)
	});
	console.log(JSON.stringify(receipt, null, 2));
	if (execute && receipt.steps.some((s) => s.status !== 'passed' && s.status !== 'dry-run'))
		process.exitCode = 1;
}

await main();
