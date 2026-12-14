import type { BrowserApi } from '../../utils/browserApi';
import type { HubScope, SetScopeResult } from '../../lib/projects-sessions/personalScopeData.types';

export const HUB_PERSONAL_PATH = '/api/hub-personal' as const;

const VALID_SCOPES: readonly HubScope[] = ['work', 'personal', 'both'];

/** Thin typed browser transport for SetScope (POST /api/hub-personal { action: 'set-scope', scope }). */
export function setScope(api: BrowserApi, scope: HubScope): Promise<SetScopeResult> {
	if (!VALID_SCOPES.includes(scope)) {
		throw Object.assign(new Error('scope must be work, personal, or both'), {
			code: 'MALFORMED_REQUEST'
		});
	}
	return api.send<SetScopeResult>('POST', HUB_PERSONAL_PATH, { action: 'set-scope', scope });
}
