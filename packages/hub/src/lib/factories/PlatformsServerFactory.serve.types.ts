import type { SessionRecord } from '../../models/accounts-access/HubAuthStore.types';
import type { PlatformReleasesStore } from './PlatformsServerFactory.releaseStore.types';
import type { TrustedOwnerProject } from '../../routes/api/projects/[project]/ownerProjectScope.types';

export type PlatformsRouteAction = 'list' | 'detail' | 'release';

export interface PlatformsServerDeps {
	readonly ownerId?: string;
	readonly sessions: { resolve(request: Request): Promise<SessionRecord | null> } | null;
	readonly resolveProject: ((projectId: string) => Promise<TrustedOwnerProject | null>) | null;
	readonly releaseStore?: PlatformReleasesStore | null;
}
