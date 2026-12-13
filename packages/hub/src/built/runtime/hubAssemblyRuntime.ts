import { hubPageForRoute } from '../hubPagesRoutes';
import {
	actionProp,
	bindingFailure,
	expectedModule,
	fetchInput,
	HubAssemblyError,
	outputValue,
	parseApiRequest,
	runStep,
	scalarProp
} from './hubAssemblySteps';
import type {
	HubAssemblyBinding,
	HubAssemblyDeps,
	HubAssemblyFailure,
	HubAssemblyInput,
	HubAssemblyManifest,
	HubAssemblyResult,
	HubAssemblyRuntime,
	HubPageId
} from './hubAssemblyRuntime.types';

export { HubAssemblyError } from './hubAssemblySteps';

/**
 * Composition identity only: plan target name -> shell bag or page id.
 * Both the Hub<Name>Page targets of the main plans and the short targets of
 * the sibling plans (Home, Agents, ...) name the same built pages. Binding
 * rows themselves stay plan-owned in the manifest.
 */
const targetPage: Readonly<Record<string, HubPageId | 'shell'>> = {
	HubPagesShell: 'shell',
	HubHomePage: 'home',
	Home: 'home',
	HubAgentsPage: 'agents',
	Agents: 'agents',
	HubNeedsYouAnswerPage: 'needsYouAnswer',
	NeedsYouAnswer: 'needsYouAnswer',
	HubPlansPage: 'plans',
	HubProjectsPage: 'projects',
	HubRemindersPage: 'reminders',
	HubScheduledPage: 'scheduled',
	HubSettingsPage: 'settings',
	HubTaskDetailPage: 'taskDetail',
	TaskDetail: 'taskDetail',
	HubTasksPage: 'tasks',
	HubProjectDetailPage: 'projectDetail',
	HubVaultPage: 'vault',
	Vault: 'vault'
};

/** Flatten portable-manifest plans into rows carrying their plan target. */
export function flattenHubAssemblyManifest(manifest: HubAssemblyManifest): HubAssemblyBinding[] {
	return manifest.plans.flatMap((plan) =>
		plan.bindings.map((row) => ({ ...row, target: plan.target }))
	);
}

/**
 * Resolve HubPages props from the plan-owned manifest: shell bindings plus
 * the active page's bindings only. Every unresolved binding omits its prop
 * and records one failure; nothing is defaulted or fabricated. Route
 * bindings produce no prop because the built pages navigate by href.
 */
export async function resolveHubAssembly(
	deps: HubAssemblyDeps,
	input: HubAssemblyInput
): Promise<HubAssemblyResult> {
	const active: HubPageId | null =
		input.page ?? (input.route === undefined ? null : hubPageForRoute(input.route));
	const failures: HubAssemblyFailure[] = [];
	const shell: Record<string, unknown> = {};
	const views: Record<string, Record<string, unknown>> = {};
	const seen = new Set<string>();

	for (const binding of flattenHubAssemblyManifest(deps.manifest)) {
		const scope = targetPage[binding.target];
		if (scope === undefined) {
			failures.push(bindingFailure(binding, 'UNKNOWN_TARGET', `unknown target ${binding.target}`));
			continue;
		}
		if (scope !== 'shell' && scope !== active) continue;
		if (binding.kind === 'route') continue;
		if (binding.kind !== 'action' && binding.kind !== 'field') {
			failures.push(
				bindingFailure(binding, 'UNKNOWN_KIND', `unknown binding kind ${binding.kind}`)
			);
			continue;
		}
		const bag = scope === 'shell' ? shell : (views[scope] ??= {});
		const key = `${binding.target}::${binding.prop}`;
		if (seen.has(key)) {
			delete bag[binding.prop];
			failures.push(
				bindingFailure(
					binding,
					'DUPLICATE_PROP',
					`duplicate prop ${binding.prop} for ${binding.target}`
				)
			);
			continue;
		}
		seen.add(key);
		if (binding.module !== expectedModule(binding)) {
			failures.push(
				bindingFailure(
					binding,
					'MODULE_MISMATCH',
					`module ${binding.module} does not match factory/step`
				)
			);
			continue;
		}
		const step = deps.steps[`${binding.factory}::${binding.step}`];
		if (!step) {
			failures.push(
				bindingFailure(
					binding,
					'STEP_MISSING',
					`no registered step for ${binding.factory}/${binding.step}`
				)
			);
			continue;
		}
		const apiRequest = parseApiRequest(binding.apiRequest);
		if (!apiRequest) {
			failures.push(
				bindingFailure(binding, 'BAD_API_REQUEST', `unusable apiRequest ${binding.apiRequest}`)
			);
			continue;
		}
		try {
			if (binding.kind === 'field') {
				const output = await runStep(
					binding,
					step,
					await fetchInput(binding, apiRequest, deps.adapter)
				);
				bag[binding.prop] = scalarProp(binding, outputValue(output, binding.port));
			} else {
				bag[binding.prop] = actionProp(binding, apiRequest, step, deps.adapter);
			}
		} catch (error) {
			failures.push(
				error instanceof HubAssemblyError
					? bindingFailure(binding, error.code, error.message)
					: bindingFailure(binding, 'STEP_ERROR', `${binding.factory}/${binding.step} failed`)
			);
		}
	}

	return {
		props: {
			...(input.page !== undefined ? { page: input.page } : {}),
			...(input.route !== undefined ? { route: input.route } : {}),
			shell: shell as HubAssemblyResult['props']['shell'],
			views: views as HubAssemblyResult['props']['views']
		},
		failures
	};
}

/** Bind deps once; the returned resolver is what mountlive passes props from. */
export function createHubAssemblyRuntime(deps: HubAssemblyDeps): HubAssemblyRuntime {
	return { resolve: (input) => resolveHubAssembly(deps, input) };
}
