import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { expect, test } from 'vitest';

const repoRoot = process.cwd();
const unitsDir = join(repoRoot, 'specification/units');
const buildCmdDir = 'src/commands/development-tooling/build-command';

test('every build-command module and dependency is indexed in specification/units (#1372)', () => {
	const unitFiles = readdirSync(unitsDir).filter(
		(f) => f.startsWith('command.development-tooling-build') && f.endsWith('.json')
	);
	const indexedSources = new Set<string>();
	const dependencies = new Set<string>();
	for (const file of unitFiles) {
		const manifest = JSON.parse(readFileSync(join(unitsDir, file), 'utf8')) as {
			owns?: { source?: string[] };
			dependencies?: Array<{ unit?: string }>;
		};
		for (const src of manifest.owns?.source ?? []) indexedSources.add(src);
		for (const dep of manifest.dependencies ?? []) {
			if (dep.unit) dependencies.add(dep.unit);
		}
	}

	const actualSources = readdirSync(join(repoRoot, buildCmdDir))
		.filter((f) => f.endsWith('.ts'))
		.map((f) => posix.join(buildCmdDir, f))
		.sort();
	const missingSources = actualSources.filter((src) => !indexedSources.has(src));
	expect(missingSources).toEqual([]);

	const missingDepManifests = [...dependencies]
		.filter((id) => !existsSync(join(unitsDir, `${id}.json`)))
		.sort();
	expect(missingDepManifests).toEqual([]);
});
