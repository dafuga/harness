import type { areaLandingFixture } from './areaLandingFixture';
export type Peer = 'alpha' | 'beta';
export type Fixture = Awaited<ReturnType<typeof areaLandingFixture>>;
