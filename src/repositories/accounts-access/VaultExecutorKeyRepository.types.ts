// @harness-uid u_kyxkdgahxj
/** Signs bytes with the executor's installed key: P-256, IEEE P1363, base64url. */
export type VaultExecutorSigner = (bytes: Buffer) => string;
