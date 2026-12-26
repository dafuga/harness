import type { BrowserFacts } from '../../../../../remote/src/models/networking-security/RemoteBrowser.types';
import type { PrivateBrowserListItem } from '$reports/components/projects-sessions/hub-home/PrivateBrowserViewer.types';
import type {
	AccountNativeCall,
	AccountNativeReply
} from '../../../../models/development-tooling/Environment.types';
import { json } from './capacitorAccountCodec';

export async function readBrowserSessions(
	send: (call: AccountNativeCall) => Promise<AccountNativeReply>
): Promise<(PrivateBrowserListItem & BrowserFacts)[]> {
	const reply = await send({ method: 'GET', path: '/api/remote/browsers' });
	return json<{ browsers?: (PrivateBrowserListItem & BrowserFacts)[] }>(reply).browsers ?? [];
}
