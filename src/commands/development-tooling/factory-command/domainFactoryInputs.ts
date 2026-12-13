// @harness-uid u_kw7hf3onif
import type { DomainFactoryInput } from './domainFactoryInputs.types';
import { agentsDomainFactoryInput } from './domainAgentsFactoryInputs';
import { explorerDomainFactoryInput } from './domainExplorerFactoryInputs';
import { needsYouDomainFactoryInput } from './domainNeedsYouFactoryInputs';
import { plansDomainFactoryInput } from './domainPlansFactoryInputs';
import { projectsDomainFactoryInput } from './domainProjectsFactoryInputs';
import { remindersDomainFactoryInput } from './domainRemindersFactoryInputs';
import { scheduledDomainFactoryInput } from './domainScheduledFactoryInputs';
import { settingsDomainFactoryInput } from './domainSettingsFactoryInputs';
import { statusDomainFactoryInput } from './domainStatusFactoryInputs';
import { tasksDomainFactoryInput } from './domainTasksFactoryInputs';
import { vaultDomainFactoryInput } from './domainVaultFactoryInputs';

export type { DomainFactoryInput, DomainFactoryStepInput } from './domainFactoryInputs.types';

/** One inventory per Hub domain. Each step is a real client call or a local derivation. */
export const domainFactoryInputs: DomainFactoryInput[] = [
	tasksDomainFactoryInput,
	remindersDomainFactoryInput,
	agentsDomainFactoryInput,
	projectsDomainFactoryInput,
	plansDomainFactoryInput,
	scheduledDomainFactoryInput,
	needsYouDomainFactoryInput,
	vaultDomainFactoryInput,
	settingsDomainFactoryInput,
	statusDomainFactoryInput,
	explorerDomainFactoryInput
];

export function domainFactoryInput(domain: string): DomainFactoryInput {
	const found = domainFactoryInputs.find(
		(entry) => entry.domain === domain || entry.factory === domain
	);
	if (!found) throw new Error(`unknown domain ${domain}`);
	return found;
}

/** The exact-step-ID brief the design factory draws from, in the proven goal format. */
export function domainFactoryGoal(input: DomainFactoryInput): string {
	const lines = input.steps.map((s) => `${s.id} port ${s.port} ${s.apiRequest} ${s.label}`);
	return [
		`Nonvisual runtime ${input.factory} for the signed-in Harness Hub. ${input.summary}`,
		'Implement only the following EXACT step IDs. Every sink state, including failed if present, must appear in states.terminal. Include a transition to each reachable terminal.',
		'One code step per ID. Use existing contracts and declared tools only, with no UI generation.',
		...lines,
		'Use typed inputs and outputs. Local only means derive the value from caller data, no I/O.',
		input.steps.some((step) => step.proposal)
			? 'Plan client and server together. Client calls the proposed route and the server invokes the shared typed data module. Plan the actual result contract, not a request descriptor. No direct network or database calls during planning.'
			: 'HTTP and navigate steps return the typed request descriptor {method, path, body} as output data for the Hub adapter to execute later. Declare no outside actions and no permissions for HTTP or navigate steps; they are data ports, never factory deps.',
		'Reject malformed requests without side effects. Never fabricate a response or expose secrets.',
		'Use the exact step IDs above unchanged, and no other steps.'
	].join('\n');
}

/** A domain is an inventory. Only one backend operation belongs in an executable factory. */
export function operationPlans(name: string): DomainFactoryInput[] {
	const domain = domainFactoryInputs.find((d) => d.domain === name || d.factory === name);
	if (!domain) return [];
	return domain.steps
		.filter(
			(step) =>
				step.port !== 'navigate' &&
				step.apiRequest !== 'local only' &&
				!/^(present-|select-|filter-|group-|summarize|count-|open-(task|plan|detail|create)$|authorize-row$)/.test(
					step.id
				)
		)
		.map((step) => {
			const id = step.id === 'complete' || step.id === 'snooze' ? step.id + '-reminder' : step.id;
			const factory = id
				.split('-')
				.map((word) => word.charAt(0).toUpperCase() + word.slice(1))
				.join('');
			const operation = step;
			const module = domain.domain + 'Data';
			return {
				...domain,
				factory,
				steps: [operation],
				summary: [
					'One operation only. ' + operation.label,
					operation.proposal
						? 'New proposed endpoint. TasksData directly queries ' +
							operation.proposal.storage +
							' with bound parameters. Derive owner from authenticated session only. ' +
							operation.proposal.prerequisite +
							' No unrelated reads. Validate CSRF on writes. Mock with typed fixtures.'
						: '',
					'Reuse the shared ' +
						module +
						' data module for typed access to the existing service or D1 directly.',
					'No duplicated SQL, intermediate models, formatting, navigation or unrelated steps.',
					'Client ' + operation.client + '. Server ' + operation.server + '.',
					'Inputs ' +
						operation.inputs.join(', ') +
						'. Outputs ' +
						operation.outputs.join(', ') +
						'.',
					'Consumers ' + domain.consumers.join(', ') + '.'
				].join(' ')
			};
		});
}
