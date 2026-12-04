// @harness-uid u_cszcozq3zp
import type { EnrollmentCodeStoreAdapterConfig } from './EnrollmentCodeStoreAdapter.types';

export class EnrollmentCodeStoreAdapter {
	constructor(private readonly config: EnrollmentCodeStoreAdapterConfig = {}) {}

	connect(): string {
		return this.config.name ?? 'enrollment-code-store';
	}
}

export type { EnrollmentCodeStoreAdapterConfig } from './EnrollmentCodeStoreAdapter.types';
