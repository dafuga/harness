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
	if (names.includes('previousDesign') || names.includes('draftDesign')) {
		return [
			'PrototypeFactory data contract: validatedRequest = {requestText:string,previousDesign:Design|null}. A NEW design MUST accept previousDesign:null. Missing field is invalid. Use null in one passing new-design sample.',
			'Design = {title:string,pages:[{id:string,title:string,subtitle:string,layout:"board"|"gallery"|"list"|"stack"|"split"|"tabs"|"grid",sections:[{title:string,view?:string,records:[{title:string,project:string,meta:string,detail:string,action:string,preview?:{view:string,items:string[]}}]}]}]}. Allow optional view on each section and optional preview on any record. These may be omitted. Preserve both exactly when present. No other keys, IDs, paths or links required.',
			'The model returns {draftDesign:Design}. Preserve all fields. Navigation is implicit by page ID. Action is a nonempty local label on each record, never code. Compare stable page values against previousDesign?.pages ?? []. All pages change on new.',
			'Use explicit type guards and function declarations for fail helpers (function fail(code:string):never, never a const arrow as TS cannot narrow unknown after it). Write readable multiline code. Do not require elements, mockRecords, routes, section IDs, or action objects.'
		];
	}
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
