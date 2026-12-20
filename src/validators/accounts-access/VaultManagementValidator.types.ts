// @harness-uid u_3on7v2pdwd
import type { z } from 'zod';
import type { vaultManagementResponses } from './VaultManagementValidator';

export type VaultManagementOperation = 'requests' | 'request' | 'cancel' | 'resend' | 'devices';
export type VaultManagementResponse = z.output<
	(typeof vaultManagementResponses)[VaultManagementOperation]
>;
