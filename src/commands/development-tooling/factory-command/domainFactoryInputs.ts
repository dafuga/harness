// @harness-uid u_kw7hf3onif
import type { DomainFactoryInput, DomainFactoryStepInput } from './domainFactoryInputs.types';
import { agentsDomainFactoryInput } from './domainAgentsFactoryInputs';
import { explorerDomainFactoryInput } from './domainExplorerFactoryInputs';
import { needsYouDomainFactoryInput } from './domainNeedsYouFactoryInputs';
import { plansDomainFactoryInput } from './domainPlansFactoryInputs';
import { projectsDomainFactoryInput } from './domainProjectsFactoryInputs';
import { remindersDomainFactoryInput } from './domainRemindersFactoryInputs';
import { scheduledDomainFactoryInput } from './domainScheduledFactoryInputs';
import { authBrief, settingsDomainFactoryInput } from './domainSettingsFactoryInputs';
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

const readPaths: Record<string, string> = {
	ReadOpenAsks: 'needs-you',
	ReadReminders: 'reminders',
	ReadStoredReminders: 'reminders/stored',
	ReadPlans: 'plans',
	ReadAgents: 'agents',
	ReadScheduled: 'scheduled',
	ReadProviderPreference: 'settings/provider',
	ReadQuota: 'status/quota',
	ReadOverviewStatus: 'status/overview',
	ReadRequests: 'vault/requests',
	ReadChiefMessages: 'chief/messages'
};
export const domainReadNames = Object.keys(readPaths);
function dedicatedRead(
	step: DomainFactoryStepInput,
	name: string,
	module: string
): DomainFactoryStepInput {
	const auth = authBrief(name);
	if (auth) return { ...step, port: 'request', outputs: ['request'], label: auth };
	const path = readPaths[name];
	if (!path) return step;
	const single = ['ReadQuota', 'ReadProviderPreference', 'ReadOverviewStatus', 'ReadChiefMessages'].includes(name);
	const inputs = single ? (name === 'ReadChiefMessages' ? ['after?'] : []) : ['cursor?', 'limit?'];
	if (name === 'ReadScheduled') inputs.push('source?');
	const outputs = single ? step.outputs : [...step.outputs, 'nextCursor'];
	const table = 'hub_' + path.replace(/[-/]/g, '_');
	const label = step.label
		.replace(
			'snapshot.openAsks',
			'the owner queue with every choice, effect, recommendation and confirmation kind'
		)
		.replace('live snapshot', 'live')
		.replace('from the personal snapshot', 'in the permitted scope')
		.replace(' carried by the home snapshot', '');
	return {
		...step,
		port: outputs[0],
		label: name === 'ReadScheduled' ? label + ' Accept optional source all, tracker or claude, reject other values. Pass source to D1 before pagination.' : label,
		apiRequest: 'GET /api/' + path,
		inputs,
		outputs,
		server: 'Proposed ' + module + '.' + name,
		client: 'Proposed signed-in ' + name + ' client',
		proposal: {
			storage: 'D1 ' + table + ' (proposed)',
			prerequisite:
				'Owner-scoped migration and sync of only allowed fields. Never accept caller identity or SQL. Use d1:read once with operation ' +
				name +
				' and only the listed inputs. Return the exact typed result. Only expose redacted summaries for Vault.'
		}
	};
}

/** A domain is an inventory. Only one backend operation belongs in an executable factory. */
export function operationPlans(name: string): DomainFactoryInput[] {
	const domain = domainFactoryInputs.find((d) => d.domain === name || d.factory === name);
	if (!domain) return [];
	return domain.steps
		.filter(
			(step) =>
				step.id !== 'read-overview-asks' &&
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
			const module = domain.domain + 'Data';
			const operation = dedicatedRead(step, factory, module);
			return {
				...domain,
				factory,
				steps: [operation],
				summary: [
					'One operation only. ' + operation.label,
					operation.proposal
						? 'New proposed endpoint. ' +
							module +
							' directly queries ' +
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

export function answerLines(part: { name: string; stepId: string }) {
	return part.name === 'SubmitAnswer' && part.stepId === 'submit-answer'
		? [
				'Exact tracker answer contract. Inputs {ask:{itemId,agentId,question,options:[{label,effect,recommended}],confirm?},choice:{option:number,confirmed?:true}|{text:string},answerId:string}. Return ONLY {answerRequest:{method:"POST",path:"/api/hub-home/chat",body:{kind:"answer",id:answerId,itemId:ask.itemId,agentId:ask.agentId,question:ask.question,text,...optionalFields}}}. No headers or url. For any 1-based choice.option in range use text=ask.options[option-1].label.trim() and include option. For ask.confirm deploy/money/secret require choice.confirmed true on options and include confirmed:true. Other: trim choice.text (1-2000 chars), omit option and confirmed. Reject stale ask.stale===true. Use these exact success sample shapes.'
			]
		: [];
}

export function readLines(
	part: { name: string; contract: { outputs: string[] } },
	families?: string[]
) {
	if (authBrief(part.name)) return [authBrief(part.name)];
	if ((!families || families.includes('d1')) && domainReadNames.includes(part.name)) {
		const outKeys = part.contract.outputs;
		const keysJson = JSON.stringify(outKeys);
		const replySample = JSON.stringify(Object.fromEntries(outKeys.map((k) => [k, `<${k}>`])));
		return [
			`Call deps.d1("read",{operation:"${part.name}",...validatedInputs}) exactly once. No SQL, identity, request descriptor or HTTP calls. Return the exact reply object with keys ${keysJson}. Example: const reply = await deps.d1("read", { operation: "${part.name}" }); /* verify reply is a record containing ${keysJson} */ return reply; NEVER construct a new return object, rename keys (e.g. status->overview), or synthesize/copy nested fields like syncedAt. For list reads cursor and limit are BOTH OPTIONAL. Accept {} on first page, forwarding only operation. Scheduled accepts source alone (all, tracker or claude). Do not default absent keys. Omit absent optional keys. Valid cursor is a nonempty string, NEVER null, including samples. Limit must be an integer 1 to 100. Use {cursor:"page-two",limit:20} for list success inputs. In EVERY success sample script $actions: {"d1:read":{reply:${replySample}}} with the exact top-level keys ${keysJson}.`
		];
	}
	return null;
}
