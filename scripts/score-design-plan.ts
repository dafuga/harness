// @harness-uid u_kkngllbxvw
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { readDesignRun, review, validateDesign } from './score-build-plan/designInputs';
import { designReport } from './score-build-plan/designReport';

async function artifact(path: string) {
	const bytes = await readFile(path);
	return {
		hash: createHash('sha256').update(bytes).digest('hex'),
		value: JSON.parse(bytes.toString('utf8')) as unknown
	};
}
export async function scoreDesignPlan(args: string[]) {
	const { values } = parseArgs({
		args,
		options: {
			reference: { type: 'string' },
			generated: { type: 'string' },
			review: { type: 'string' },
			help: { type: 'boolean', short: 'h' }
		}
	});
	const usage =
		'bun scripts/score-design-plan.ts --reference <design rubric.json> --generated <design-only run.json> [--review <correspondences.json>]';
	if (values.help) {
		console.log(usage);
		return;
	}
	if (!values.reference || !values.generated) throw new TypeError(usage);
	const [ref, gen, matching] = await Promise.all([
		artifact(values.reference),
		artifact(values.generated),
		values.review ? artifact(values.review) : undefined
	]);
	const links = matching ? review.parse(matching.value) : undefined;
	if (links && (links.referenceHash !== ref.hash || links.generatedHash !== gen.hash))
		throw new TypeError('Correspondences belong to different input bytes');
	const expected = validateDesign(ref.value),
		actual = readDesignRun(gen.value);
	console.log(designReport(expected, actual.page, links ?? { parts: [], needs: [] }));
	console.log(
		'## Model receipts\n\n| Step | Attempt | Model | Effort | Minutes | USD |\n| --- | --- | --- | --- | ---: | ---: |'
	);
	for (const s of actual.steps)
		console.log(
			'| ' +
				[s.stage, s.attempt, s.model, s.effort, s.minutes.toFixed(3), s.costUsd.toFixed(6)].join(
					' | '
				) +
				' |'
		);
	console.log(
		'\nDesign library supplied to this run: ' +
			(actual.library.join(', ') || 'empty') +
			'. The renderer supplies the full-page row.\n'
	);
	console.log(
		'Reference SHA-256: ' +
			ref.hash +
			'\n\nGenerated SHA-256: ' +
			gen.hash +
			'\n\nCorrespondences: ' +
			(matching?.hash ?? 'exact design labels only')
	);
}
if (import.meta.main)
	scoreDesignPlan(process.argv.slice(2)).catch((e: Error) => {
		console.error(e.message);
		process.exitCode = 1;
	});
