// @harness-uid u_kw7hf3onif
import type { FactorySpec } from '../../../../packages/factory-runtime/src';

/** A minimal factory.json; typed so the prompt's shape follows the factory spec. */
const FACTORY_JSON_SHAPE: FactorySpec = {
	schemaVersion: 1,
	name: 'NoteTaker',
	summary: 'Turns a brief into notes.',
	context: { app: 'notes', environment: 'mock', actsFor: 'owner', readableData: ['brief'] },
	budget: { maxRunUsd: 1, reserveBeforeCallUsd: 0.1 },
	permissions: [{ action: 'git:commit', scope: 'repo', limits: { maxPerRun: 1 } }],
	steps: [
		{
			id: 'write-notes',
			summary: 'Write notes from the brief.',
			kind: 'code',
			inputs: ['brief'],
			outputs: ['notes'],
			placement: 'server',
			mock: { mode: 'fixture' }
		}
	],
	interface: {
		inputs: [{ name: 'brief', type: 'string', description: 'What to note.' }],
		outputs: [{ name: 'notes', type: 'string', description: 'The notes.' }],
		errors: [{ code: 'EMPTY_BRIEF', when: 'The brief is empty.' }]
	},
	states: {
		initial: 'idle',
		terminal: ['done'],
		nodes: [
			{ id: 'idle', description: 'Waiting.' },
			{ id: 'done', description: 'Notes written.' }
		],
		transitions: [{ from: 'idle', to: 'done', on: 'write-notes' }]
	},
	flows: [{ name: 'main', steps: ['write-notes'], description: 'Brief to notes.' }],
	failures: [{ action: 'git:commit', failure: 'push refused', handling: 'stop' }],
	data: [{ name: 'notes', owner: 'owner', fields: ['text'], persistence: 'git' }]
};

const DOC_SHAPES: Record<string, unknown> = { 'factory.json': FACTORY_JSON_SHAPE };

/** Prompt lines showing the shape of each known shared document a part reads or writes. */
export function sharedDocShapeLines(names: string[]): string[] {
	return [...new Set(names)]
		.filter((name) => Object.hasOwn(DOC_SHAPES, name))
		.map(
			(name) =>
				`${name} has this shape (a small example; read its fields by these names): ${JSON.stringify(DOC_SHAPES[name])}`
		);
}
