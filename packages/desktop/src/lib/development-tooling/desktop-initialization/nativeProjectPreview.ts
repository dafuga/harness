// @harness-uid u_bt6e76o6y5
import type { AuthOptions } from './NativeAuthService.types';
import { NativeSignInError } from './NativeAuthService.types';
import type { NativeProjectPreviewRequest } from '../../../models/development-tooling/DesktopBridge.types';
import { replyLimit } from '../../verification-evidence/select-environment/capacitor-account-adapter/capacitorAccountCodec';
import {
	parseProjectPreviewResponse,
	projectPreviewCall,
	projectPreviewQuery
} from '../../verification-evidence/select-environment/capacitor-account-adapter/projectPreviewCodec';

/** Executes an allowlisted Hub project preview call with the current main-process account only. */
export async function readProjectPreview(
	{ http, store }: AuthOptions,
	input: Parameters<NativeProjectPreviewRequest>[0],
	isCurrent: () => boolean
): Promise<{ status: number; data: unknown }> {
	const call = projectPreviewCall(input);
	const fullPath = `${call.path}${projectPreviewQuery(call.query)}`;
	const isPost = call.method === 'POST';
	const request: RequestInit | undefined = isPost
		? { method: 'POST', body: JSON.stringify(call.body) }
		: undefined;
	const session = store.generation;
	const credential = await http.authorize();
	const sameAccount = () => isCurrent() && store.generation === session;
	if (!sameAccount()) throw new NativeSignInError('The Harness account changed.');
	const response = await http.requestRaw(fullPath, credential, request, isPost);
	const text = await response.text();
	if (new TextEncoder().encode(text).byteLength > replyLimit)
		throw new NativeSignInError('The Harness Hub answer exceeded the size limit.');
	if (!sameAccount()) throw new NativeSignInError('The Harness account changed.');
	if (response.status === 401) await http.denySession(credential.principalId);
	return parseProjectPreviewResponse(response.status, text);
}
