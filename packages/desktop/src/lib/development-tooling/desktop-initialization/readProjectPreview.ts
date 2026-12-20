import type { AuthOptions } from './NativeAuthService.types';
import { NativeSignInError } from './NativeAuthService.types';
import {
	parsePreviewReply,
	projectPreviewCall
} from '../../verification-evidence/select-environment/capacitor-account-adapter/projectPreviewCall';
import type { NativeProjectPreviewRequest } from '../../../models/development-tooling/DesktopBridge.types';

/** Sends one allowlisted project preview request using only the active native Hub account. */
export async function readProjectPreview(
	{ http, store }: AuthOptions,
	input: Parameters<NativeProjectPreviewRequest>[0],
	isCurrent: () => boolean
): Promise<{ status: number; data: unknown }> {
	const call = projectPreviewCall(input);
	const query = call.query ? `?${new URLSearchParams(call.query)}` : '';
	const request =
		call.method === 'POST' ? { method: 'POST', body: JSON.stringify(call.body) } : undefined;
	const session = store.generation;
	const credential = await http.authorize();
	const sameAccount = () => isCurrent() && store.generation === session;
	if (!sameAccount()) throw new NativeSignInError('The Harness account changed.');
	const response = await http.requestStatus(`${call.path}${query}`, credential, request);
	const text = await response.text();
	if (!sameAccount()) throw new NativeSignInError('The Harness account changed.');
	if (response.status === 401) await http.denySession(credential.principalId);
	return parsePreviewReply(response.status, text);
}
