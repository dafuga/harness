// @harness-uid u_kw7hf3onif
import type { FactoryJsonRecord } from './factoryBuild.types';
import type { FactoryRunStepReceipt, FactoryRunStepSpec } from './factoryRun.types';
import { z } from 'zod';
import { factorySpecSchema } from '../../../../packages/factory-runtime/src';
import type { FactoryJudgeRow } from './factoryPlan.types';
import { FACTORY_SHARED_CATALOG } from './factorySharedCatalog';

/** How the runner makes each shared step input the catalog names. */
const MAKERS: Record<string, () => unknown> = {
	'factory-spec-schema': () => z.toJSONSchema(factorySpecSchema, { unrepresentable: 'any' })
};

const WHAT: Record<string, string> = {
	'factory-spec-schema':
		'the JSON Schema (draft 2020-12, made by zod toJSONSchema) that factory.json must match; validate factory.json with it instead of copying its rules into code, and report each problem with its full path and what the schema expects there (an object, a number, one of the allowed values)'
};

/**
 * Every catalogued shared step input with its real value, as the factory runner and the build
 * judge's finishing rows receive it.
 * @pure
 */
export function factorySharedInputs(): Record<string, unknown> {
	const names = FACTORY_SHARED_CATALOG.flatMap((entry) => entry.stepInput ?? []);
	return Object.fromEntries(
		names.filter((name) => Object.hasOwn(MAKERS, name)).map((name) => [name, MAKERS[name]()])
	);
}

/**
 * A row sample with the real value of each shared step input it reads; failure rows keep their
 * own values so they can still send a bad one.
 * @pure
 */
export function withSharedInputs(
	row: FactoryJudgeRow,
	sample: FactoryJsonRecord
): FactoryJsonRecord {
	if (row.lane === 'failure' || row.scenario === 'failure') return sample;
	const shared = Object.entries(factorySharedInputs()).filter(([name]) => name in sample);
	return shared.length === 0 ? sample : { ...sample, ...Object.fromEntries(shared) };
}

/** Prompt lines naming each shared step input a part reads and where it comes from. @pure */
export function sharedInputLines(inputs: string[]): string[] {
	return inputs
		.filter((name) => Object.hasOwn(WHAT, name))
		.map(
			(name) =>
				`${name} is supplied by the factory runner and the judge, never invented: it is ${WHAT[name]}. Samples may name it with any placeholder; finishing rows run with the real value.`
		);
}

/**
 * A step's input: the run inputs merged with every earlier step's outputs (later outputs win),
 * plus `step-receipts` (the receipts so far). A declared input `a|b|c` gets the first present one.
 * @pure
 */
export function factoryStepInput(
	bag: FactoryJsonRecord,
	step: FactoryRunStepSpec,
	receipts: FactoryRunStepReceipt[]
): FactoryJsonRecord {
	const input: Record<string, unknown> = { ...bag, 'step-receipts': receipts };
	const declaredInputs = step.inputs ?? [];
	const declaresMock = declaredInputs.some((name) => name.split('|').includes('mock'));
	if (!declaresMock) delete input.mock;
	for (const name of declaredInputs) {
		if (!name.includes('|') || input[name] !== undefined) continue;
		const first = name.split('|').find((alt) => input[alt] !== undefined);
		if (first) input[name] = input[first];
	}
	if (step.id === 'publish-and-post-review' && declaredInputs.includes('shared component marks'))
		supplyPlanMarks(input);
	return input;
}

// plan-shared returns component records. The publisher interprets strings as
// additional git paths and a top-level object as registry settings.
function supplyPlanMarks(input: FactoryJsonRecord) {
	if (input['shared component marks'] !== undefined) return;
	const components = input['plan-shared output: shared components'];
	if (!Array.isArray(components) || !components.length) return;
	if (components.every((part) => part && typeof part === 'object' && !Array.isArray(part)))
		input['shared component marks'] = components;
}
