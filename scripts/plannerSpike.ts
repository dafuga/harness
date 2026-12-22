// Local advisory search only. Never run discovered code or authorize a capability from a text match.
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { listFactoryModules } from '../packages/factory-runtime/src/workflows/factory-line/modules/factoryModules.ts';
import type { Brief, FactoryEntry } from '../packages/engine/src/index.ts';

// Apple's on-device English sentence model. Input travels on stdin, never in executable text.
const embed = `
import Foundation
import NaturalLanguage
let lines = try JSONDecoder().decode([String].self,from:FileHandle.standardInput.readDataToEndOfFile())
guard let model = NLEmbedding.sentenceEmbedding(for:.english) else {
  fatalError("English sentence model unavailable")
}
let vectors = try lines.map { text -> [Double] in
  guard let vector = model.vector(for:text) else { throw CocoaError(.fileReadCorruptFile) }
  return vector
}
FileHandle.standardOutput.write(try JSONEncoder().encode(vectors))
`;
const vectors = new Map<string, number[]>();
function vectorize(lines: string[]) {
	const unseen = [...new Set(lines.filter((l) => !vectors.has(l)))];
	if (!unseen.length) return;
	const data = execFileSync('/usr/bin/swift', ['-e', embed], {
		input: JSON.stringify(unseen),
		maxBuffer: 16000000
	});
	const values: number[][] = JSON.parse(data.toString());
	unseen.forEach((text, i) => vectors.set(text, values[i]!));
}
export function factories() {
	const root = 'designs/factories';
	const built = new Set(
		execFileSync('git', ['ls-files', 'output/built-factories/**/steps/**/*.ts'], {
			encoding: 'utf8'
		}).split('\n')
	);
	return readdirSync(root, { withFileTypes: true })
		.filter((d) => d.isDirectory())
		.map((d) => {
			const file = root + '/' + d.name + '/factory.json';
			const spec: FactoryEntry = JSON.parse(readFileSync(file, 'utf8'));
			const { name, summary, steps, context, permissions } = spec;
			const hasSteps =
				steps.length > 0 &&
				steps.every((s) =>
					built.has('output/built-factories/' + name + '/steps/' + s.id + '/' + s.id + '.ts')
				);
			return {
				name,
				file,
				summary,
				context,
				permissions,
				hasSteps,
				outputs: steps.flatMap((s) => s.outputs)
			};
		});
}
import { searchCatalog } from '../packages/engine/src/index.ts';
export function plan(brief: Brief, entries = factories(), loadModules = listFactoryModules) {
	return searchCatalog(
		brief,
		entries,
		loadModules,
		(lines) => {
			vectorize(lines);
			return vectors;
		},
		'Apple NLEmbedding English + word overlap'
	);
}
export const pageBrief: Brief = {
	goal: 'Show the list of plans, ticket progress and the steps inside a selected plan.',
	context: { app: 'hub', actsFor: 'owner', environment: 'live' },
	permissions: [{ action: 'plans:read', scope: 'authorized-plans' }],
	outputs: ['plan-summary-cards', 'plan-detail', 'plan-state']
};
export const exampleBrief: Brief = {
	goal: 'Prepare a private illustrated digest of saved reading lists.',
	context: { app: 'hub', actsFor: 'owner', environment: 'live' },
	permissions: [],
	outputs: ['reading-digest-pictures'],
	jobs: [
		'Decide whether the session belongs to the owner before allowing access.',
		'Fetch data from a Hub address without following redirects.',
		'Take pictures of an HTML sheet offline at several sizes.'
	]
};
