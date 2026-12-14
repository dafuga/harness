// @harness-uid u_kw7hf3onif
import { runDomainFactory } from '../src/commands/development-tooling/factory-command/domainFactoryRunner';

/**
 * Repeatable domain-factory runner. Dry run lists commands; --execute runs
 * design, design approval and planning only. Wait for forwarding before any build.
 */
async function main(): Promise<void> {
	const args = process.argv.slice(2);
	const itemIdx = args.indexOf('--item');
	const itemEq = args.find((a) => a.startsWith('--item='));
	const item = itemEq ? itemEq.slice('--item='.length) : itemIdx >= 0 ? args[itemIdx + 1] : undefined;
	const domain =
		args.find((arg, i) => !arg.startsWith('--') && !(itemIdx >= 0 && i === itemIdx + 1)) ?? 'Tasks';
	const execute = args.includes('--execute');
	const receipt = await runDomainFactory(domain, {
		root: process.cwd(),
		item,
		execute,
		onProgress: (line) => console.log(line)
	});
	console.log(JSON.stringify(receipt, null, 2));
	if (execute && receipt.steps.some((s) => s.status !== 'passed' && s.status !== 'dry-run'))
		process.exitCode = 1;
}

await main();
