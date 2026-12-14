import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { hubDockModel } from '../packages/reports/src/components/projects-sessions/hub-home/hubDockModel';
import {
	CHIEF_WIDGET_CONTRACTS,
	CHIEF_WIDGET_SCENARIOS,
	CHIEF_WIDGET_TARGET_PATH,
	chiefWidgetBuildCommandInput,
	chiefWidgetDesignCommandInput,
	chiefWidgetPlanCommandInput,
	chiefWidgetTestFactoryInput
} from '../src/commands/development-tooling/factory-command/chiefWidgetInputs';
import { designInputs } from '../src/commands/development-tooling/factory-command/uiDesignRun';
import {
	correctHubComponentBindings,
	coverage,
	uiStates
} from '../src/commands/development-tooling/factory-command/uiWiringPlan';

const NOW = Date.parse('2026-12-13T17:05:00.000Z');

describe('ChiefWidget design, plan, build and TestFactory command inputs', () => {
	it('builds canonical UIDesignFactory inputs accepted by designInputs()', () => {
		const cmd = chiefWidgetDesignCommandInput({ item: 'it-cos', mock: true });
		expect(cmd.kind).toBe('component');
		expect(cmd.name).toBe('ChiefWidget');
		expect(cmd.options.design).toBe(true);
		expect(cmd.options.designTier).toBe('core');

		const resolved = designInputs(cmd.options, cmd.supplied, {
			name: cmd.name,
			budget: Number(cmd.options.budgetUsd),
			item: cmd.options.item
		});
		expect(resolved).toMatchObject({
			'page-name': 'ChiefWidget',
			'canvas-name': 'chief-widget',
			'budget-usd': 2,
			'tracker-item': 'it-cos',
			'no-publish': true
		});
		expect(resolved.goal).toContain('HubAgentDock');
		expect(resolved.goal).toContain('HomeCosChatContext');
		expect(resolved['design-constraints']).toContain('--hx-*');
		expect(resolved['design-constraints']).toContain('390x844');
	});

	it('builds UIPlanFactory and UIBuildFactory inputs for the separate shell component', () => {
		const plan = chiefWidgetPlanCommandInput({ manifest: 'designs/chief-widget/manifest.json' });
		expect(plan.options.plan).toBe(true);
		expect(plan.options.publish).toBe(false);
		expect(plan.supplied['--mock']).toBe(true);
		expect(plan.supplied['no-publish']).toBe(true);

		const build = chiefWidgetBuildCommandInput({ item: 'it-cos', concurrency: 2 });
		expect(build.options).toMatchObject({
			parts: ['ChiefWidget'],
			target: 'component',
			mode: 'create',
			designTier: 'core',
			video: true,
			mock: true
		});
		expect(build.supplied).toMatchObject({
			from: 'HEAD',
			concurrency: 2,
			reusedContracts: CHIEF_WIDGET_CONTRACTS
		});
	});

	it('plans all nine ChiefWidget states and reuses HubAgentDock and HomeCosChatContext contracts', () => {
		expect(CHIEF_WIDGET_SCENARIOS.map((scenario) => scenario.id)).toEqual([
			'closed',
			'open',
			'typing',
			'sending',
			'streaming',
			'error',
			'offline',
			'unread',
			'phone'
		]);

		for (const scenario of CHIEF_WIDGET_SCENARIOS) {
			expect(scenario.capture).toBe('element');
			expect(scenario.maxHorizontalOverflowPx).toBe(0);
			expect(scenario.minTouchTargetPx).toBe(44);
			const model = hubDockModel(scenario.contract.source, NOW);
			expect(model.reachable[0]?.id).toBe('cos');
		}

		const byId = Object.fromEntries(CHIEF_WIDGET_SCENARIOS.map((s) => [s.id, s]));
		expect(byId.closed.contract.isOpen).toBe(false);
		expect(byId.open.contract.isOpen).toBe(true);
		expect(byId.typing.contract.itemContext?.id).toBe('it-42');
		expect(byId.typing.contract.draft).toBeTruthy();
		expect(byId.sending.contract.pending).toBe(true);
		expect(byId.sending.contract.receipt?.status).toBe('queued');
		expect(byId.streaming.contract.streaming).toBe(true);
		expect(byId.streaming.contract.agentState).toBe('working');
		expect(byId.error.contract.receipt?.status).toBe('refused');
		expect(byId.offline.contract.agentState).toBe('offline');
		expect(byId.unread.contract.unreadCount).toBe(1);
		expect(byId.unread.contract.openAsks).toHaveLength(1);
		expect(byId.phone.viewport).toEqual({
			device: 'phone',
			width: 390,
			height: 844,
			modal: true
		});
	});

	it('aligns TestFactory input with TestFactory/factory.json budget and target contracts', () => {
		const specPath = join(import.meta.dirname, '../designs/factories/TestFactory/factory.json');
		const spec = JSON.parse(readFileSync(specPath, 'utf8')) as {
			name: string;
			budget: { maxRunUsd: number };
		};
		expect(spec.name).toBe('TestFactory');

		const mockInput = chiefWidgetTestFactoryInput({ mock: true });
		expect(mockInput).toMatchObject({
			targetType: 'module',
			targetPath: CHIEF_WIDGET_TARGET_PATH,
			mode: 'mock',
			budgetUsd: 0
		});
		expect(mockInput.declaredSchemas).toEqual(
			expect.arrayContaining(['HubDockSource', 'HomeCosChatTarget', 'HomeChatInput'])
		);
		expect(mockInput.sampleInput.scenarios).toHaveLength(9);

		const aiInput = chiefWidgetTestFactoryInput({ mock: false, budgetUsd: 5 });
		expect(aiInput.mode).toBe('ai');
		expect(aiInput.budgetUsd).toBeLessThanOrEqual(spec.budget.maxRunUsd);
	});

	it('binds ChiefOfStaffWidget operations without duplicate selectors or unmapped composer action', () => {
		const root = join(import.meta.dirname, '..');
		const comp = 'packages/reports/src/built/components/ChiefOfStaffWidget.svelte';
		const proposed = [
			{ kind: 'action' as const, selector: 'textarea.cos-composer-input', label: 'Draft', component: comp, prop: 'onDraft', factory: 'ui-local', step: 'draft', port: 'draft' },
			{ kind: 'field' as const, selector: 'textarea.cos-composer-input', label: 'Draft', component: comp, prop: 'draft', factory: 'ui-local', step: 'draft', port: 'draft' },
			{ kind: 'field' as const, selector: 'div.cos-messages', label: 'Messages', component: comp, prop: 'messages', factory: 'ReadChiefMessages', step: 'read-chief-messages', port: 'messages' },
			{ kind: 'field' as const, selector: 'span.cos-widget-status', label: 'Session', component: comp, prop: 'session', factory: 'ReadSession', step: 'read-session', port: 'request' },
			{ kind: 'action' as const, selector: 'button.cos-close-btn', label: 'Close', component: comp, prop: 'close', factory: 'ui-local', step: 'close', port: 'close' },
			{ kind: 'action' as const, selector: 'button.cos-send-btn', label: 'Send', component: comp, prop: 'send', factory: 'SendChiefMessage', step: 'send-chief-message', port: 'text' }
		];
		const bindings = correctHubComponentBindings(root, 'ChiefOfStaffWidget', proposed);
		expect(bindings.find((b) => b.prop === 'messages')).toMatchObject({
			factory: 'ReadChiefMessages',
			apiRequest: 'GET /api/chief/messages'
		});
		expect(bindings.find((b) => b.prop === 'session')).toMatchObject({
			factory: 'ReadSession',
			apiRequest: 'GET /api/auth/status'
		});
		expect(bindings.find((b) => b.prop === 'computers')).toMatchObject({
			factory: 'ReadComputers',
			apiRequest: 'GET /api/remote/hosts'
		});
		expect(bindings.find((b) => b.prop === 'sendChiefMessage')).toMatchObject({
			factory: 'SendChiefMessage',
			apiRequest: 'POST /api/hub-home/chat'
		});
		const inventory = [
			{ kind: 'action' as const, selector: 'textarea.cos-composer-input', label: 'Message draft' },
			{ kind: 'field' as const, selector: 'textarea.cos-composer-input', label: 'textarea.cos-composer-input' },
			{ kind: 'action' as const, selector: 'button.cos-send-btn', label: 'Send' },
			{ kind: 'action' as const, selector: 'button.cos-close-btn', label: 'Close' }
		];
		const issues: string[] = [];
		coverage(
			inventory,
			{
				bindings,
				states: uiStates.map((name) =>
					name === 'populated' ? { name, when: 'open with messages', shows: 'thread' } : { name, notApplicable: 'covered' }
				)
			},
			issues
		);
		expect(issues).toEqual([]);
	});
});
