import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { readGenerated, readReference } from './score-build-plan/inputs';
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

async function main() {
	const { values } = parseArgs({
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
	if (!values.reference || !values['reference-crops'] || !values.generated) throw new Error(usage);
	const [ref, crops, gen] = await Promise.all([
		artifact(values.reference),
		artifact(values['reference-crops']),
		artifact(values.generated)
	]);
	const output = report(readReference(ref.value, crops.value), readGenerated(gen.value));
	console.log(
		output +
			'\n| Input | SHA-256 |\n| --- | --- |\n' +
			[
				['Reference plan', ref.hash],
				['Reference crop manifest', crops.hash],
				['Generator run', gen.hash]
			]
				.map(([label, hash]) => '| ' + label + ' | ' + hash + ' |')
				.join('\n')
	);
}
main().catch((error: Error) => {
	console.error(error.message);
	process.exitCode = 1;
});
