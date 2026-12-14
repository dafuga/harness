// @harness-uid u_kw7hf3onif
import type { FactoryJsonValue } from './factoryBuild.types';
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
			kind: 'ai',
			ai: {
				model: 'claude-sonnet-5-5',
				effort: 'medium',
				fallbackOrder: ['claude-sonnet-5-5'],
				promptFile: 'prompts/write-notes.md',
				tools: [],
				spendCap: { perRunUsd: 0.5, perMinuteUsd: 0.5 },
				timeoutMs: 60000,
				validationCheck: { name: 'notes-present', mode: 'shape' }
			},
			inputs: ['brief'],
			outputs: ['draft'],
			placement: 'server',
			mock: { mode: 'fixture' }
		},
		{
			id: 'save-notes',
			summary: 'Commit the notes.',
			kind: 'code',
			inputs: ['draft'],
			outputs: ['notes'],
			after: ['write-notes'],
			placement: 'host:local',
			outsideActions: ['git:commit'],
			mock: { mode: 'local-fake' }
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
		transitions: [{ from: 'idle', to: 'done', on: 'save-notes' }]
	},
	flows: [{ name: 'main', steps: ['write-notes', 'save-notes'], description: 'Brief to notes.' }],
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
				`${name} has this shape (a small example; read its fields by these names, an ai step's model is ai.model; the example is only a shape, so never copy its names or steps into samples or outputs): ${JSON.stringify(DOC_SHAPES[name])}`
		);
}

const stepIds = (value: unknown): string =>
	JSON.stringify(Array.isArray(value) ? value.map((step) => (step as { id?: unknown })?.id) : null);

/** Name of the shared document example a model reply copies (same name and step ids), if any. */
export function copiedDocShape(reply: FactoryJsonValue): string | undefined {
	if (!reply || typeof reply !== 'object') return undefined;
	const values = [reply, ...Object.values(reply)];
	return Object.entries(DOC_SHAPES).find(([, shape]) => {
		const example = shape as { name: string; steps: unknown };
		return values.some((value) => {
			const doc = value as { name?: unknown; steps?: unknown } | null;
			return doc?.name === example.name && stepIds(doc.steps) === stepIds(example.steps);
		});
	})?.[0];
}
