import type { EmailProofDelivery } from '../../src/models/accounts-access/HubAuth.types';
import type { EmailProofMessage } from '../../src/models/accounts-access/HubAuth.types';
import type { hubFixture, nativeEnrollmentFixture } from './hubFixture';

export interface HubOptions {
	github?: boolean;
	delivery?: boolean;
}

export interface FakeDelivery extends EmailProofDelivery {
	sent: EmailProofMessage[];
	failing: boolean;
}

export type HubFixture = Awaited<ReturnType<typeof hubFixture>>;

export type EnrollmentFixtureProof = Awaited<
	ReturnType<Awaited<ReturnType<typeof nativeEnrollmentFixture>>['sign']>
>;
