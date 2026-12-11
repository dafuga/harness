// @harness-uid u_mivrfzcqpq
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { FactorySpec, FactoryStep } from '../../../../packages/factory-runtime/src';
import { ExpectedCliError } from '../../../core/errors';
import { assertOfflineEnvironment } from '../../development-tooling/build-command/buildStages';
import type { FactoryDesignModelCaller, FactoryDesignOptions } from './factoryDesign.types';

const PRODUCTION_URL_PATTERN = /^https?:\/\/(?!127\.0\.0\.1|localhost|\[::1\])/i;

/** Refuse production environments and live remote destinations when mock mode is active. */
export function assertMockFactoryDesignSafe(options: FactoryDesignOptions): void {
	const env = options.env ?? process.env;
	if (env.NODE_ENV === 'production' || env.HARNESS_ENV === 'production') {
		throw new ExpectedCliError('Mock factory design refuses production environments.');
	}
	if (options.reviewUrl && PRODUCTION_URL_PATTERN.test(options.reviewUrl)) {
		throw new ExpectedCliError(
			`Mock factory design refuses production review destination: ${options.reviewUrl}`
		);
	}
	for (const key of ['HARNESS_TRACKER_URL', 'HARNESS_HUB_URL', 'TRACKER_API_URL']) {
		const value = env[key];
		if (value && PRODUCTION_URL_PATTERN.test(value)) {
			throw new ExpectedCliError(`Mock factory design refuses production destination in ${key}.`);
		}
	}
	assertOfflineEnvironment(env);
}

function tryReadFixture(root: string, name: string): FactorySpec | null {
	if (!/^[A-Za-z][A-Za-z0-9_-]*$/.test(name)) return null;
	const project = join(root, 'test/support/factories', name + '.factory.json');
	if (existsSync(project)) {
		const fixture = JSON.parse(readFileSync(project, 'utf8')) as FactorySpec;
		if (fixture?.name !== name)
			throw new ExpectedCliError('Factory replay name must match ' + name);
		return fixture;
	}
	if (name.toLowerCase() !== 'doorlock') return null;
	const candidates = [
		join(root, 'test/support/factories/door-lock.factory.json'),
		join(process.cwd(), 'test/support/factories/door-lock.factory.json')
	];
	for (const file of candidates) {
		if (existsSync(file)) return JSON.parse(readFileSync(file, 'utf8')) as FactorySpec;
	}
	return null;
}

function defaultMockSteps(slug: string): FactoryStep[] {
	const receipt = { recordCost: true, recordInputsHash: true, resumable: true };
	const codeStep = (id: string, summary: string, extra: Partial<FactoryStep>): FactoryStep =>
		({
			id,
			kind: 'code',
			summary,
			inputs: ['requestId'],
			outputs: ['payload'],
			placement: 'server',
			failurePolicy: 'stop',
			mock: { mode: 'fixture', fixture: `mock-${id}`, refusePaidCalls: true },
			receipt,
			...extra
		}) as FactoryStep;
	return [
		codeStep('load-input', 'Read and normalize incoming request.', { placement: 'client' }),
		codeStep('validate-input', 'Validate payload invariants.', {
			inputs: ['payload'],
			outputs: ['validated'],
			after: ['load-input'],
			parallelGroup: 'checks'
		}),
		{
			id: 'decide-action',
			kind: 'ai',
			summary: 'Choose the next action under policy constraints.',
			inputs: ['validated'],
			outputs: ['decision'],
			join: ['validate-input'],
			placement: 'server',
			ai: {
				model: 'claude-haiku-5-5',
				effort: 'max',
				fallbackOrder: ['claude-haiku-5-5'],
				promptFile: `prompts/${slug}-decide.md`,
				tools: ['load-input'],
				spendCap: { perRunUsd: 0.1, perMinuteUsd: 0.2 },
				timeoutMs: 15000,
				validationCheck: { name: 'decision-shape', mode: 'shape' }
			},
			failurePolicy: 'stop',
			mock: { mode: 'scripted-replay', fixture: 'mock-replay', refusePaidCalls: true },
			receipt
		},
		codeStep('emit-result', 'Emit the final result through the fake provider.', {
			inputs: ['decision'],
			outputs: ['status'],
			after: ['decide-action'],
			placement: 'host:local-worker',
			outsideActions: [`${slug}.notify`],
			mock: { mode: 'local-fake', fixture: 'mock-provider', refusePaidCalls: true }
		})
	];
}

function defaultMockSections(name: string, slug: string) {
	return {
		interface: {
			inputs: [{ name: 'requestId', type: 'string', description: 'Unique request identifier.' }],
			outputs: [{ name: 'status', type: 'string', description: 'Final factory outcome.' }],
			errors: [{ code: 'NOTIFY_FAILED', when: 'Outside notification provider fails.' }]
		},
		states: {
			initial: 'idle',
			terminal: ['done', 'failed'],
			nodes: [
				{ id: 'idle', description: 'Awaiting request.' },
				{ id: 'running', description: 'Executing steps.' },
				{ id: 'done', description: 'Completed successfully.' },
				{ id: 'failed', description: 'Stopped due to error.' }
			],
			transitions: [
				{ from: 'idle', to: 'running', on: 'start' },
				{ from: 'running', to: 'done', on: 'succeed' },
				{ from: 'running', to: 'failed', on: 'fail' }
			]
		},
		flows: [
			{
				name: 'default-flow',
				steps: ['load-input', 'validate-input', 'decide-action', 'emit-result'],
				description: 'Standard end-to-end execution.'
			}
		],
		failures: [
			{
				action: `${slug}.notify`,
				failure: 'Provider unavailable.',
				handling: 'Stop the line and return NOTIFY_FAILED.'
			}
		],
		data: [
			{
				name: `${name}Record`,
				owner: 'mock-app',
				fields: ['requestId', 'status'],
				persistence: 'memory' as const
			}
		]
	};
}

/** Synthesize a deterministic, schema-valid v1 FactorySpec for offline mock runs. */
export function buildMockFactorySpec(root: string, name: string, goal?: string): FactorySpec {
	const fixture = tryReadFixture(root, name);
	if (fixture) return fixture;
	const slug = name.toLowerCase();
	const trimmed = goal?.trim();
	return {
		schemaVersion: 1,
		name,
		summary:
			trimmed && trimmed.length > 0 ? trimmed : `Offline mock factory specification for ${name}.`,
		context: { app: 'mock-app', environment: 'mock', actsFor: 'operator', readableData: ['input'] },
		budget: { maxRunUsd: 0.25, reserveBeforeCallUsd: 0.05, onCap: 'stop' },
		permissions: [{ action: `${slug}.notify`, scope: 'mock:local', limits: { maxPerRun: 1 } }],
		parallelGroups: [
			{ id: 'checks', fanOut: 'static', concurrencyLimit: 2, joinStep: 'decide-action' }
		],
		steps: defaultMockSteps(slug),
		...defaultMockSections(name, slug)
	};
}

/** Fake model for --mock: answers through the live model-caller path with a fixture, at no cost. */
export function createMockFactoryDesignCaller(
	root: string,
	name: string,
	brief: string
): FactoryDesignModelCaller {
	const summary = brief.split('\n')[0];
	return async (request) => ({
		model: request.model,
		costUsd: 0,
		data: buildMockFactorySpec(root, name, summary)
	});
}
