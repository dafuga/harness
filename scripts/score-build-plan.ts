// @harness-uid u_3r3rtgtukp
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { parseArgs } from 'node:util';
import { readGenerated, readReference } from './score-build-plan/inputs';
import { withRetry } from './score-build-plan/retries';
import { report } from './score-build-plan/report';

const usage =
	'bun scripts/score-build-plan.ts --reference <handwritten --plan --json output> --reference-crops <crops.json> --generated <run.json>';
async function artifact(path: string) {
	const bytes = await readFile(path);
	return {
		value: JSON.parse(bytes.toString('utf8')) as unknown,
		hash: createHash('sha256').update(bytes).digest('hex')
	};
}

async function retryInputs(path: string, value: unknown, page: ReturnType<typeof readGenerated>) {
	const hashes: string[][] = [];
	for (const [i, step] of (page.steps ?? []).entries()) {
		if (step.units) continue;
		const name = 'step-' + step.stage + '-' + step.attempt + '.json';
		const file = await artifact(join(dirname(path), name)).catch((error: NodeJS.ErrnoException) => {
			if (error.code === 'ENOENT') return undefined;
			throw error;
		});
		if (file && page.steps) {
			page.steps[i] = withRetry(step, file.value, value, page);
			hashes.push([name, file.hash]);
		}
	}
	return hashes;
}

export async function scoreBuildPlan(args: string[]) {
	const { values } = parseArgs({
		args,
		options: {
			reference: { type: 'string' },
			'reference-crops': { type: 'string' },
			generated: { type: 'string' },
			help: { type: 'boolean', short: 'h' }
		}
	});
	if (values.help) {
		console.log(usage);
		return;
	}
	if (!values.reference || !values['reference-crops'] || !values.generated)
		throw new TypeError(usage);
	const [ref, crops, gen] = await Promise.all([
		artifact(values.reference),
		artifact(values['reference-crops']),
		artifact(values.generated)
	]);
	const page = readGenerated(gen.value);
	const retries = await retryInputs(values.generated, gen.value, page);
	const output = report(readReference(ref.value, crops.value), page);
	console.log(
		output +
			'\n| Input | SHA-256 |\n| --- | --- |\n' +
			[
				['Reference plan', ref.hash],
				['Reference crop manifest', crops.hash],
				['Generator run', gen.hash],
				...retries
			]
				.map(([label, hash]) => '| ' + label + ' | ' + hash + ' |')
				.join('\n')
	);
}
if (import.meta.main)
	scoreBuildPlan(process.argv.slice(2)).catch((error: Error) => {
		console.error(error.message);
		process.exitCode = 1;
	});
