// @harness-uid u_h2cj5iwl23
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { stepWorkspace, vitestStepCheck } from './stepCheck';
import { fixtureBody, placeFixtures, type RowFixture } from './stepFixture';

export interface ProbeTarget {
	cwd: string;
	unit: string;
	caseId: string;
	sources: string[];
	signal: AbortSignal;
}

export type FixtureProbe = (
	fixture: RowFixture,
	target: ProbeTarget
) => Promise<string | undefined>;

/** Real browser runs are heavy: only a few at once across all modules. */
const width = Math.max(1, Number(process.env.HARNESS_CONTRACT_PROBES ?? 4));
let running = 0;
const queue: (() => void)[] = [];
async function slot<T>(job: () => Promise<T>): Promise<T> {
	if (running >= width) await new Promise<void>((go) => queue.push(go));
	else running++;
	try {
		return await job();
	} finally {
		const next = queue.shift();
		if (next) next();
		else running--;
	}
}

/** Mount and run one fixture against the real component. Returns what went wrong, or nothing. */
export const probeFixture: FixtureProbe = (fixture, target) => {
	const workspace = stepWorkspace(target.sources[0] ?? '');
	placeFixtures([{ fixture }], workspace, target.sources);
	const body = fixtureBody(fixture);
	if (!body) return Promise.resolve('The fixture data could not be turned into a test.');
	const file = join(
		workspace,
		'test/h12bs4-contract-evidence',
		`${target.unit}.${target.caseId}.fixture.step.test.ts`
	);
	const helper = relative(dirname(file), 'scripts/contract-pipeline/browserCase');
	const source = [
		'import { expect, test } from "vitest";',
		`import { browserCase } from ${JSON.stringify(helper)};`,
		`test(${JSON.stringify(target.caseId)}, () => browserCase(async ({ page, mount }) => {\n${body}\n}), 40_000);`
	].join('\n');
	return slot(async () => {
		const path = join(target.cwd, file);
		mkdirSync(dirname(path), { recursive: true });
		writeFileSync(path, source);
		try {
			const result = await vitestStepCheck(target.cwd)(file, target.signal);
			return result.ok ? undefined : (result.diagnostic ?? 'The fixture test failed.');
		} finally {
			rmSync(path, { force: true });
		}
	});
};
