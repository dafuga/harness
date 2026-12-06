// @harness-uid u_s6cbo3yjed
import type { SlackAssistantMethod } from './SlackWebApi.types';

export type SlackMethod =
	| 'auth.test'
	| 'chat.postMessage'
	| 'apps.connections.open'
	| 'users.conversations'
	| 'conversations.history'
	| 'conversations.replies'
	| SlackAssistantMethod;
