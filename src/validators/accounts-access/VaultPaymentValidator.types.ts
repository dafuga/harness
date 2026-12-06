// @harness-uid u_uuanriimeu
import type { z } from 'zod';
import type { vaultPaymentScope } from './VaultPaymentValidator';

export type VaultPaymentScope = z.infer<typeof vaultPaymentScope>;

/** Untrusted wire input handed to the purchase validator before it is parsed. */
export type VaultWireInput = string | number | boolean | null | undefined | object;
