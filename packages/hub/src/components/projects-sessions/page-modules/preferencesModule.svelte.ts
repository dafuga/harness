import type {
	AgentPreferences,
	NotificationPreferences,
	TaskPreferences
} from '$reports/lib/projects-sessions/hub-home/SettingsFactory.types';
import type { HubSettingsStorage } from '../hubSettingsHost.types';

/** What this account chose on this device: Tasks layout, digest, default agent and model. */
export function preferencesModule(options: {
	account: string | undefined;
	storage: HubSettingsStorage;
	tasks: TaskPreferences;
	/** The workspace shell keeps its own copy of the Tasks choice and saves it. */
	shareTasks?: (next: TaskPreferences) => boolean;
}) {
	const { account, storage, shareTasks } = options;
	let tasks = $state<TaskPreferences>(options.tasks);
	let agents = $state<AgentPreferences>({ defaultAgentId: null, defaultModel: null });
	let digest = $state(false);
	const saved = $state({ tasks: true, digest: true, agents: true });
	return {
		get tasks() {
			return tasks;
		},
		get agents() {
			return agents;
		},
		get digest() {
			return digest;
		},
		saved,
		start() {
			tasks = storage.readTaskPreferences(account);
			agents = storage.readAgentPreferences(account);
			digest = storage.readNotificationPreferences(account).digest;
		},
		saveTasks({ split, layout }: { split: unknown; layout: unknown }) {
			tasks = { split: split === true, layout: layout === 'list' ? 'list' : 'board' };
			saved.tasks = shareTasks ? shareTasks(tasks) : storage.saveTaskPreferences(account, tasks);
		},
		saveAgents({ agent, model }: { agent: unknown; model: unknown }) {
			const text = (value: unknown) => (typeof value === 'string' ? value : null);
			agents = { defaultAgentId: text(agent), defaultModel: text(model) };
			saved.agents = storage.saveAgentPreferences(account, agents);
		},
		saveDigest(next: { digest: unknown; quiet: NotificationPreferences['quiet'] }) {
			digest = next.digest === true;
			saved.digest = storage.saveNotificationPreferences(account, { quiet: next.quiet, digest });
		}
	};
}
