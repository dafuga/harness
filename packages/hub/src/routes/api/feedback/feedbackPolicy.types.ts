import type { Actor } from 'collaboration';
import type { outgoingGateway } from '../../(projects-sessions)/api/outgoing-drafts/outgoingGateway';
export interface FeedbackStore {
	put(
		key: string,
		value: string,
		options: { httpMetadata: { contentType: string } }
	): Promise<unknown>;
}

export interface FeedbackSession {
	kind: string;
	resource: string;
	actor: Actor;
}

export interface FeedbackDeps {
	ownerId?: string;
	allowedActorIds?: readonly string[];
	sessions?: { resolve: (request: Request) => Promise<FeedbackSession | null> } | null;
	bucket?: FeedbackStore;
	db?: D1Database;
	accounts?: DurableObjectNamespace | null;
	gateway?: ReturnType<typeof outgoingGateway>;
	fetcher?: typeof fetch;
	newId?: () => string;
	now: number;
}
