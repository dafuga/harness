/** How the Worker verified a caller: its own node key, the shared key, or the import token. */
export type HubVerification = 'node' | 'shared' | 'admin';

export type HubGateDecision = { refused: Response } | { verified: HubVerification };
