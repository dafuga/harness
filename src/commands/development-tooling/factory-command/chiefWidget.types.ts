// @harness-uid u_kw7hf3onif
import type {
	HomeAgent,
	HomeAgentState,
	HomeChatInput,
	HomeChatReceipt,
	HomeMessage,
	HomeOpenAsk
} from '../../../../packages/reports/src/lib/projects-sessions/hub-home/hubHome.types';
import type {
	HubDockSource,
	HubDockView
} from '../../../../packages/reports/src/components/projects-sessions/hub-home/hubDockModel.types';
import type { HomeChatItemContext } from '../../../../packages/reports/src/components/projects-sessions/hub-home/hubHomeChatContext.types';
import type { BuildOptions } from '../build-command/buildStages.types';

/** The nine planned Chief of Staff widget states covered by design, build and TestFactory. */
export type ChiefWidgetStateId =
	| 'closed'
	| 'open'
	| 'typing'
	| 'sending'
	| 'streaming'
	| 'error'
	| 'offline'
	| 'unread'
	| 'phone';

export type ChiefWidgetDevice = 'desktop' | 'tablet' | 'phone';

export interface ChiefWidgetViewport {
	device: ChiefWidgetDevice;
	width: number;
	height: number;
	modal: boolean;
}

/** Reused HubAgentDock and HomeCosChatContext state snapshot for one scenario. */
export interface ChiefWidgetContractState {
	isOpen: boolean;
	view: HubDockView;
	agentState: HomeAgentState;
	source: HubDockSource;
	itemContext?: HomeChatItemContext;
	askId?: string;
	draft: string;
	pending: boolean;
	streaming: boolean;
	unreadCount: number;
	receipt?: HomeChatReceipt;
	feedback?: string;
	lastInput?: HomeChatInput;
	messages: HomeMessage[];
	openAsks: HomeOpenAsk[];
}

export interface ChiefWidgetScenario {
	id: ChiefWidgetStateId;
	title: string;
	viewport: ChiefWidgetViewport;
	capture: 'element';
	maxHorizontalOverflowPx: 0;
	minTouchTargetPx: 44;
	contract: ChiefWidgetContractState;
	assertions: string[];
}

export interface ChiefWidgetInputOptions {
	item?: string;
	canvas?: string;
	outDir?: string;
	manifest?: string;
	mock?: boolean;
	publish?: boolean;
	budgetUsd?: number;
	designTier?: 'variant' | 'page' | 'core';
	mode?: 'create' | 'change';
	concurrency?: number;
}

export interface ChiefWidgetCommandInput {
	kind: 'component';
	name: 'ChiefWidget';
	options: BuildOptions;
	supplied: Record<string, unknown>;
}

export interface ChiefWidgetTestFactoryInput {
	targetType: 'module';
	targetPath: string;
	mode: 'mock' | 'ai';
	budgetUsd: number;
	declaredSchemas: string[];
	sampleInput: {
		component: 'ChiefWidget';
		shellHost: string;
		reusedContracts: {
			dockComponent: string;
			dockModel: string;
			cosChatContext: string;
		};
		scenarios: ChiefWidgetScenario[];
	};
}

export type ChiefWidgetAgentFixture = HomeAgent;
