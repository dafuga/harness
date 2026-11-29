// @harness-uid u_2hd3qsbmei
import type { SyncCall } from './syncPolicy.types';

export type Handler = (call: SyncCall) => Promise<Response> | Response;
