import type { SessionRecord } from '../../../../../models/accounts-access/HubAuthStore.types';
import type { TrustedOwnerProject } from '../ownerProjectScope.types';

export type PlatformsRouteAction = 'list' | 'detail';

export interface PlatformsServerDeps {
	readonly ownerId?: string;
	readonly sessions: { resolve(request: Request): Promise<SessionRecord | null> } | null;
	readonly resolveProject: ((projectId: string) => Promise<TrustedOwnerProject | null>) | null;
}
