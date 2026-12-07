// @harness-uid u_g7wjmluofx
// @harness-uid u_mp915merge
import { parseArgs } from 'node:util';
import { ExpectedCliError } from '../src/core/errors';
import { createLiveMergeDeps } from './merge-passing-parts/liveMergeDeps';
import { mergePartPr } from './merge-passing-parts/mergePartPr';

const usage =
	'bun scripts/merge-passing-parts.ts --pr <number> --item <tracker-id> [--target main] [--receipt <ref-or-path>] [--dry-run] [--json]';

export async function runMergePassingParts(
	argv: string[] = process.argv.slice(2)
): Promise<number> {
	const { values } = parseArgs({
		args: argv,
		options: {
			pr: { type: 'string' },
			item: { type: 'string' },
			target: { type: 'string' },
			receipt: { type: 'string' },
			'dry-run': { type: 'boolean' },
			json: { type: 'boolean' },
			help: { type: 'boolean' }
		}
	});
	if (values.help) {
		console.log(usage);
		return 0;
	}
	const pr = Number(values.pr);
	if (!Number.isInteger(pr) || pr <= 0)
		throw new ExpectedCliError(`Expected --pr <number>.\n${usage}`);
	if (!values.item?.trim()) throw new ExpectedCliError(`Expected --item <tracker-id>.\n${usage}`);

	const outcome = await mergePartPr(
		{
			pr,
			item: values.item.trim(),
			target: values.target ?? 'main',
			receiptRef: values.receipt,
			dryRun: values['dry-run']
		},
		createLiveMergeDeps(process.cwd())
	);
	console.log(JSON.stringify(outcome, null, values.json ? undefined : 2));
	return outcome.status === 'refused' ? 1 : 0;
}

if (import.meta.main) {
	try {
		process.exitCode = await runMergePassingParts();
	} catch (error) {
		console.error(error instanceof Error ? error.message : 'Auto-merge failed.');
		process.exitCode = 1;
	}
}
