import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { partTesterCheck } from '../../../src/commands/development-tooling/build-command/part-tester/partTesterCheck';
import type { PartReport } from '../../../src/commands/development-tooling/build-command/part-tester/partTester.types';
import { fixtureCheckArgv } from './partTesterFixture';

const board = (size: string) =>
	`<!doctype html><html><head><meta name="artboard-size" content="${size}" />
<style>
html, body { margin: 0; background: #f2efe3; color: #0d1a26; font: 14px/20px sans-serif; }
main { box-sizing: border-box; padding: 16px; }
section { box-sizing: border-box; width: 100%; max-width: 360px; height: 160px; padding: 16px; background: #f2f5fa; }
h2, p { margin: 0 0 8px; padding: 0; font: inherit; }
</style></head><body><main><section><h2>Needs you</h2><p>Oldest waiting 40 min</p></section></main></body></html>`;

/**
 * The approved HubHomePage cut down to what Daniel saw wrong on 4 December: a cream page behind
 * one pale blue card, at both sizes. The built page painted the card's colour behind everything
 * at the phone size, and the whole-page check passed it: it only looked for the rows there.
 */
export const groundSheet = {
	...{ desktop: board('800x600'), phone: board('390x844') },
	visual: [
		{ name: 'HubListDetailPage', elementIds: [] as string[] },
		{ name: 'Needs card', elementIds: ['e2'] }
	],
	...{ main: ['Needs card'], shared: [] as string[][] }
};

/** The fixture page built for that sheet: plan part, file and kind, and its example props. */
export const groundPage = ['HubListDetailPage', 'shared-primitives/GroundPage.svelte', 'page'];
export const groundTexts = { title: 'Needs you', note: 'Oldest waiting 40 min' };

/** The page judged on the rows the contract stage fixed; its desktop crop here is a dot. */
export async function groundFailures(root: string, stem: string, wrong = '') {
	const folder = join(root, '.cache/out');
	const argv = fixtureCheckArgv(folder, groundPage, stem, { ...groundTexts, wrong });
	await partTesterCheck(argv, root);
	const report = JSON.parse(readFileSync(join(folder, `${stem}.json`), 'utf8')) as PartReport;
	return report.failures.filter((failure) => failure.check !== 'picture');
}
