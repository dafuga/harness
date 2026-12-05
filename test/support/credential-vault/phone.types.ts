import type { generateKeyPairSync } from 'node:crypto';

export type PrivateKey = ReturnType<typeof generateKeyPairSync>['privateKey'];

/** A device proof before its signature is added. */
export type UnsignedProof = { deviceId: string; nonce: string; payload: string };
