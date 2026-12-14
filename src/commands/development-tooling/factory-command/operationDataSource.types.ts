// @harness-uid u_kw7hf3onif
export interface OperationColumnSpec {
	name: string;
	prop: string;
	sqlType: 'TEXT' | 'INTEGER';
	tsType: 'string' | 'number';
	nullable?: boolean;
	primaryKey?: boolean;
	jsonType?: string;
}

export interface OperationSpec {
	factory: 'ReadPlans' | 'ReadRequests' | 'ReadAgents' | 'ReadOpenAsks' | 'ReadScheduled' | 'ReadReminders';
	domain: 'Plans' | 'Vault' | 'Agents' | 'NeedsYou' | 'Scheduled' | 'Reminders';
	step: string;
	apiPath: string;
	table: string;
	dataPath: string;
	dataExport: string;
	clientPath: string;
	clientExport: string;
	outputKey: string;
	itemType: string;
	sortColumn: 'updated_at' | 'created_at' | 'due_at';
	sortDirection: 'DESC' | 'ASC';
	columns: readonly OperationColumnSpec[];
}
