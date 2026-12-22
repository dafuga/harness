import type { RelayEnv } from '../../../models/networking-security/RelayHost.types';
import { hostRuntime } from '../../execution-runtimes/host-runtime/hostRuntime';
import { PublicRelayController } from './PublicRelayController';

/**
 * The computer relay, one line for every request:
 * reserve-limit (RateLimitService) > check-device-or-computer-proof (ConnectGuardMiddleware,
 * SocketAcceptService) > pair-device (PairingController) > pass-sealed-messages
 * (SocketFrameService) > respond (relayResponse).
 */
export const RelayServerFactory = {
	/** The public Worker. */
	serve: (request: Request, env: RelayEnv) => new PublicRelayController(env).handle(request),
	/** The object of one computer. */
	host: (state: DurableObjectState, env: RelayEnv) => hostRuntime(state, env)
};
