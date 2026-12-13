// @harness-uid u_kw7hf3onif
import type {
	ChiefWidgetCommandInput,
	ChiefWidgetInputOptions,
	ChiefWidgetTestFactoryInput
} from './chiefWidget.types';
import { CHIEF_WIDGET_SCENARIOS } from './chiefWidgetScenarios';

export { CHIEF_WIDGET_SCENARIOS } from './chiefWidgetScenarios';
export type * from './chiefWidget.types';

export const CHIEF_WIDGET_NAME = 'ChiefWidget' as const;
export const CHIEF_WIDGET_TARGET_PATH =
	'packages/hub/src/components/projects-sessions/ChiefWidget.svelte';

export const CHIEF_WIDGET_CONTRACTS = {
	dockComponent: 'packages/hub/src/components/projects-sessions/HubAgentDock.svelte',
	dockModel: 'packages/reports/src/components/projects-sessions/hub-home/hubDockModel.ts',
	cosChatContext:
		'packages/reports/src/components/projects-sessions/hub-home/hubHomeChatContext.svelte.ts',
	shellHost: 'packages/hub/src/components/projects-sessions/HubShellHost.svelte'
} as const;

export const CHIEF_WIDGET_GOAL =
	'Build ChiefWidget as a separate Hub shell component reusing HubAgentDock state and ' +
	'HomeCosChatContext contracts across closed, open, typing, sending, streaming, error, ' +
	'offline, unread and phone Chief states.';

export const CHIEF_WIDGET_CONSTRAINTS =
	'Use --hx-* tokens, non-overlapping launcher, bottom-right desktop overlay, 390x844 modal ' +
	'sheet on phone with 0 horizontal overflow and >=44px touch targets, and quiet role="status" feedback.';

function baseOptions(options: ChiefWidgetInputOptions, defaultBudget: number) {
	return {
		mock: options.mock ?? true,
		publish: options.publish ?? false,
		budgetUsd: String(options.budgetUsd ?? defaultBudget),
		...(options.item ? { item: options.item } : {}),
		...(options.outDir ? { out: options.outDir } : {})
	};
}

/** Command input for `harness build component ChiefWidget --design` (UIDesignFactory). */
export function chiefWidgetDesignCommandInput(
	options: ChiefWidgetInputOptions = {}
): ChiefWidgetCommandInput {
	const states = CHIEF_WIDGET_SCENARIOS.map((scenario) => scenario.id);
	return {
		kind: 'component',
		name: CHIEF_WIDGET_NAME,
		options: {
			...baseOptions(options, 2),
			design: true,
			designTier: options.designTier ?? 'core',
			canvas: options.canvas ?? 'chief-widget',
			goal: CHIEF_WIDGET_GOAL
		},
		supplied: {
			'user-brief': CHIEF_WIDGET_GOAL,
			'design-constraints': CHIEF_WIDGET_CONSTRAINTS,
			'no-publish': options.publish !== true,
			states,
			reusedContracts: CHIEF_WIDGET_CONTRACTS
		}
	};
}

/** Command input for `harness plan component ChiefWidget` (UIPlanFactory). */
export function chiefWidgetPlanCommandInput(
	options: ChiefWidgetInputOptions = {}
): ChiefWidgetCommandInput {
	const mock = options.mock ?? true;
	return {
		kind: 'component',
		name: CHIEF_WIDGET_NAME,
		options: {
			...baseOptions(options, 5),
			plan: true,
			...(options.manifest ? { manifest: options.manifest } : {})
		},
		supplied: {
			'--mock': mock,
			'no-publish': options.publish !== true,
			reusedContracts: CHIEF_WIDGET_CONTRACTS,
			scenarios: [...CHIEF_WIDGET_SCENARIOS]
		}
	};
}

/** Command input for `harness build component ChiefWidget` (UIBuildFactory). */
export function chiefWidgetBuildCommandInput(
	options: ChiefWidgetInputOptions = {}
): ChiefWidgetCommandInput {
	return {
		kind: 'component',
		name: CHIEF_WIDGET_NAME,
		options: {
			...baseOptions(options, 5),
			parts: [CHIEF_WIDGET_NAME],
			target: 'component',
			mode: options.mode ?? 'create',
			designTier: options.designTier ?? 'core',
			goal: CHIEF_WIDGET_GOAL,
			video: true
		},
		supplied: {
			from: 'HEAD',
			concurrency: options.concurrency ?? 1,
			reusedContracts: CHIEF_WIDGET_CONTRACTS,
			scenarios: [...CHIEF_WIDGET_SCENARIOS]
		}
	};
}

/** Command input for `TestFactory` screenshot and contract verification of ChiefWidget. */
export function chiefWidgetTestFactoryInput(
	options: ChiefWidgetInputOptions = {}
): ChiefWidgetTestFactoryInput {
	const mock = options.mock ?? true;
	const requestedBudget = options.budgetUsd ?? (mock ? 0 : 1);
	const budgetUsd = mock ? 0 : Math.min(requestedBudget, 1);
	return {
		targetType: 'module',
		targetPath: CHIEF_WIDGET_TARGET_PATH,
		mode: mock ? 'mock' : 'ai',
		budgetUsd,
		declaredSchemas: [
			'HubDockSource',
			'HubDockModel',
			'HubDockView',
			'HomeCosChatTarget',
			'HomeChatInput',
			'HomeChatReceipt',
			'HomeAgent',
			'HomeOpenAsk'
		],
		sampleInput: {
			component: CHIEF_WIDGET_NAME,
			shellHost: CHIEF_WIDGET_CONTRACTS.shellHost,
			reusedContracts: {
				dockComponent: CHIEF_WIDGET_CONTRACTS.dockComponent,
				dockModel: CHIEF_WIDGET_CONTRACTS.dockModel,
				cosChatContext: CHIEF_WIDGET_CONTRACTS.cosChatContext
			},
			scenarios: [...CHIEF_WIDGET_SCENARIOS]
		}
	};
}
