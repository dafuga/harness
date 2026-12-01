// @harness-uid u_h2cj5iwl23
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import type { RoundEvent, RoundInput } from './stepRounds.types';

/**
 * Keep one implement round: the code as it was judged, under `round-<n>/` with the files' own
 * paths, and `round-<n>/checks.json` with every failed check, its cause and its diagnostic. The
 * returned event names the failed checks and tells a check that stays failed from one that broke,
 * so a run shows whether the model is stuck or going backwards.
 */
export function keepRound(input: RoundInput): RoundEvent {
	const { saved, cwd, round, outcomes, assembly } = input;
	const kept = join(saved, 'round-' + round);
	for (const file of input.files) {
		mkdirSync(dirname(join(kept, file)), { recursive: true });
		writeFileSync(join(kept, file), readFileSync(resolve(cwd, file), 'utf8'));
	}
	const failed = outcomes.filter((outcome) => !outcome.ok);
	const earlier = new Map((input.before ?? []).map((outcome) => [outcome.name, outcome.ok]));
	const names = (was: boolean) =>
		failed.filter(({ name }) => earlier.get(name) === was).map(({ name }) => name);
	const event: RoundEvent = {
		event: 'implement-round',
		round,
		failed: failed.length,
		passed: outcomes.length - failed.length,
		failedChecks: failed.map(({ name, cause }) => ({ name, cause })),
		stuck: names(false),
		regressed: names(true),
		kept
	};
	mkdirSync(kept, { recursive: true });
	writeFileSync(
		join(kept, 'checks.json'),
		JSON.stringify(
			{
				...event,
				failedChecks: failed.map(({ name, cause, diagnostic }) => ({ name, cause, diagnostic })),
				assembly
			},
			null,
			1
		)
	);
	return event;
}
