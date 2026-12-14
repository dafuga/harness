// @harness-uid u_kw7hf3onif
import type { OperationColumnSpec, OperationSpec } from './operationDataSource.types';

function camel(name: string): string {
	return name.replace(/_([a-z])/g, (_, ch: string) => ch.toUpperCase());
}

function parseCols(defs: readonly string[], jsonTypes: Record<string, string> = {}): OperationColumnSpec[] {
	const core: OperationColumnSpec[] = [
		{ name: 'owner_id', prop: 'ownerId', sqlType: 'TEXT', tsType: 'string', primaryKey: true },
		{ name: 'id', prop: 'id', sqlType: 'TEXT', tsType: 'string', primaryKey: true }
	];
	const mid = defs.map((def): OperationColumnSpec => {
		const [name, kind] = def.split(':');
		const sqlType = kind.startsWith('I') ? 'INTEGER' : 'TEXT';
		const nullable = kind.endsWith('?');
		const jsonType = jsonTypes[name];
		const prop = jsonType ? name.replace(/_json$/, '') : camel(name);
		return { name, prop, sqlType, tsType: sqlType === 'INTEGER' ? 'number' : 'string', ...(nullable ? { nullable: true } : {}), ...(jsonType ? { jsonType } : {}) };
	});
	const tail: OperationColumnSpec[] = [
		{ name: 'updated_at', prop: 'updatedAt', sqlType: 'INTEGER', tsType: 'number' },
		{ name: 'synced_at', prop: 'syncedAt', sqlType: 'INTEGER', tsType: 'number' }
	];
	return [...core, ...mid, ...tail];
}

export const OPERATION_SPECS: readonly OperationSpec[] = [
	{
		factory: 'ReadPlans', domain: 'Plans', step: 'read-plans', apiPath: 'plans', table: 'hub_plans',
		dataPath: 'packages/hub/src/lib/data/PlansData.ts', dataExport: 'listPlans',
		clientPath: 'packages/hub/src/components/projects-sessions/plansClient.ts', clientExport: 'readPlans',
		outputKey: 'plans', itemType: 'PlanSummary', sortColumn: 'updated_at', sortDirection: 'DESC',
		columns: parseCols(['title:T', 'project:T?', 'state:T', 'stage:T?', 'steps_done:I', 'steps_total:I', 'steps_json:T'], { steps_json: '{ title: string; done: boolean }[]' })
	},
	{
		factory: 'ReadRequests', domain: 'Vault', step: 'read-requests', apiPath: 'vault/requests', table: 'hub_vault_requests',
		dataPath: 'packages/hub/src/lib/data/VaultData.ts', dataExport: 'listRequests',
		clientPath: 'packages/hub/src/components/projects-sessions/vaultRequestsClient.ts', clientExport: 'readRequests',
		outputKey: 'requests', itemType: 'VaultRequestSummary', sortColumn: 'updated_at', sortDirection: 'DESC',
		columns: parseCols(['agent:T', 'task_label:T', 'status:T', 'safe_outcome:T?', 'requested_at:I'])
	},
	{
		factory: 'ReadAgents', domain: 'Agents', step: 'read-agents', apiPath: 'agents', table: 'hub_agents',
		dataPath: 'packages/hub/src/lib/data/AgentsData.ts', dataExport: 'listAgents',
		clientPath: 'packages/hub/src/components/projects-sessions/agentsClient.ts', clientExport: 'readAgents',
		outputKey: 'agents', itemType: 'AgentSummary', sortColumn: 'updated_at', sortDirection: 'DESC',
		columns: parseCols(['name:T', 'state:T', 'machine:T?', 'model:T?', 'current_task:T?', 'session_count:I', 'task_count:I', 'latest_message:T?'])
	},
	{
		factory: 'ReadOpenAsks', domain: 'NeedsYou', step: 'read-open-asks', apiPath: 'needs-you', table: 'hub_needs_you',
		dataPath: 'packages/hub/src/lib/data/NeedsYouData.ts', dataExport: 'listOpenAsks',
		clientPath: 'packages/hub/src/components/projects-sessions/needsYouClient.ts', clientExport: 'readOpenAsks',
		outputKey: 'asks', itemType: 'OpenAskSummary', sortColumn: 'created_at', sortDirection: 'ASC',
		columns: parseCols(['item_id:T', 'agent_id:T', 'title:T', 'question:T', 'options_json:T', 'confirm_kind:T?', 'created_at:I'], { options_json: '{ label: string; effect: string; recommended?: true }[]' })
	},
	{
		factory: 'ReadScheduled', domain: 'Scheduled', step: 'read-scheduled', apiPath: 'scheduled', table: 'hub_scheduled',
		dataPath: 'packages/hub/src/lib/data/ScheduledData.ts', dataExport: 'listScheduled',
		clientPath: 'packages/hub/src/components/projects-sessions/scheduledClient.ts', clientExport: 'readScheduled',
		outputKey: 'runs', itemType: 'ScheduledRunSummary', sortColumn: 'due_at', sortDirection: 'ASC',
		columns: parseCols(['title:T', 'source:T', 'due_state:T', 'due_at:I', 'agent:T?', 'machine:T?', 'recurrence:T?'])
	},
	{
		factory: 'ReadReminders', domain: 'Reminders', step: 'read-reminders', apiPath: 'reminders', table: 'hub_reminders',
		dataPath: 'packages/hub/src/lib/data/RemindersData.ts', dataExport: 'listReminders',
		clientPath: 'packages/hub/src/components/projects-sessions/remindersClient.ts', clientExport: 'readReminders',
		outputKey: 'liveReminders', itemType: 'ReminderSummary', sortColumn: 'due_at', sortDirection: 'ASC',
		columns: parseCols(['item_id:T', 'title:T', 'scope:T', 'armed_at:I', 'due_at:I', 'receipt_state:T?'])
	}
];
