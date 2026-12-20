// @harness-uid u_bl6xl2h4a3
import type { CheckExecutionContextKind } from '../../../utils/projects-sessions/checkExecutionContext';

export type CheckHandoffState = 'active' | 'escalated' | 'acknowledged' | 'cleared';

export interface CheckHandoffInfo {
	kind: CheckExecutionContextKind;
	commit?: string;
	base?: string;
	requestId?: string;
}

export interface CheckHandoffRecord {
	item_id: string;
	kind: CheckExecutionContextKind;
	commit: string | null;
	base: string | null;
	request_id: string | null;
	route_host: string;
	owner: string;
	state: CheckHandoffState;
	recheck_at: number;
	last_alert_key: string | null;
	created_at: number;
	updated_at: number;
}

export interface CheckHandoffStep {
	operation?: { itemId: string; fields: Record<string, unknown>; actor: string };
}

export interface PreparedCheckHandoff {
	record: CheckHandoffRecord;
	created: boolean;
	blockReason: string;
	alertReason: string;
}
