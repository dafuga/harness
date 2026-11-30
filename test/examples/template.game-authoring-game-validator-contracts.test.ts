import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { gameValidatorContracts } from '../../src/templates/game-authoring/gameValidatorContracts';

interface ContractInput {
	name: string;
	type: string;
	unknownReason?: string;
}

interface ParsedManifest {
	schemaVersion: number;
	id: string;
	kind: string;
	status: string;
	owns: {
		symbols: string[];
	};
	contract: {
		inputs: ContractInput[];
	};
}

const unitId = 'template.game-authoring-game-validator-contracts';
const gameDocumentPath = 'specification/units/module.game-validators-game-document.json';
const levelValidatorPath = 'specification/units/module.game-validators-level-validator.json';

function parseManifest(text: string): ParsedManifest {
	return JSON.parse(text) as ParsedManifest;
}

test('Holds exactly the two validator manifest paths', () => {
	const paths = Object.keys(gameValidatorContracts).sort();

	expect(paths).toEqual([gameDocumentPath, levelValidatorPath]);

	recordExampleCases(
		{
			unitId,
			symbol: 'gameValidatorContracts',
			state: 'has-two-manifest-paths',
			evidence: 'examples-cases',
			file: 'has-two-manifest-paths.json'
		},
		[
			{
				name: 'lists both validator manifest paths',
				input: {},
				output: paths
			}
		]
	);
});

test('Each value is JSON whose id matches its path', () => {
	const summaries = Object.entries(gameValidatorContracts).map(([path, text]) => {
		const parsed = parseManifest(text);
		const expectedId = path.replace('specification/units/', '').replace('.json', '');

		expect(parsed.id).toBe(expectedId);
		expect(parsed.schemaVersion).toBe(1);
		expect(parsed.kind).toBe('module');
		expect(parsed.status).toBe('active');
		expect(text.endsWith('\n')).toBe(true);

		return {
			path,
			id: parsed.id,
			schemaVersion: parsed.schemaVersion,
			kind: parsed.kind,
			status: parsed.status,
			trailingNewline: text.endsWith('\n')
		};
	});

	recordExampleCases(
		{
			unitId,
			symbol: 'gameValidatorContracts',
			state: 'each-text-is-json-with-matching-id',
			evidence: 'examples-cases',
			file: 'each-text-is-json-with-matching-id.json'
		},
		[
			{
				name: 'parses each manifest with matching id and metadata',
				input: {},
				output: summaries
			}
		]
	);
});

test('Every unknown-typed input declares an unknownReason', () => {
	const gameDocument = parseManifest(gameValidatorContracts[gameDocumentPath] ?? '');
	const levelValidator = parseManifest(gameValidatorContracts[levelValidatorPath] ?? '');
	const manifests = [gameDocument, levelValidator];

	for (const manifest of manifests) {
		const unknownInputs = manifest.contract.inputs.filter((input) => input.type === 'unknown');
		expect(unknownInputs.length).toBeGreaterThan(0);
		for (const input of unknownInputs) {
			expect(typeof input.unknownReason).toBe('string');
			expect((input.unknownReason ?? '').trim().length).toBeGreaterThan(0);
		}
	}

	expect(gameDocument.owns.symbols).toEqual([
		'InvalidGameDocumentError',
		'validateDocument',
		'assertDocument',
		'RecordValue'
	]);
	expect(levelValidator.owns.symbols).toContain('LevelValidator.layout');
	expect(levelValidator.owns.symbols).toContain('LevelValidator.isReady');

	recordExampleCases(
		{
			unitId,
			symbol: 'gameValidatorContracts',
			state: 'unknown-inputs-declare-reasons',
			evidence: 'examples-cases',
			file: 'unknown-inputs-declare-reasons.json'
		},
		[
			{
				name: 'validates unknownReason declarations and owned symbols',
				input: {},
				output: {
					gameDocumentSymbols: gameDocument.owns.symbols,
					levelValidatorSymbols: levelValidator.owns.symbols,
					unknownReasonCounts: manifests.map(
						(manifest) =>
							manifest.contract.inputs.filter(
								(input) => input.type === 'unknown' && Boolean(input.unknownReason)
							).length
					)
				}
			}
		]
	);
});
