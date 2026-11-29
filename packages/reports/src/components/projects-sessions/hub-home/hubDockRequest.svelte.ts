// @harness-uid u_bbsaendiij
let requested = $state<string | null>(null);
/** Mounted docks. Read only on a click, so it is not reactive state. */
let docks = 0;

/**
 * Lets a page ask the agent dock to open one agent's chat. The dock is mounted by the app shell,
 * outside the page, so the two share this module instead of a context.
 */
export const hubDockRequest = {
	/** The agent whose chat was asked for and not yet opened. */
	get agentId() {
		return requested;
	},
	/** False on a page without a dock, where the caller opens its own agent view. */
	get available() {
		return docks > 0;
	},
	open(agentId: string) {
		requested = agentId;
	},
	clear() {
		requested = null;
	},
	/** Called by a mounted dock; the returned function is called when it leaves. */
	attach() {
		docks += 1;
		return () => {
			docks -= 1;
		};
	}
};
