import { TrackerHubObject as Hub } from './index';
import { productionTimerSinks } from './lib/projects-sessions/timers/productionTimerSinks';

export { default } from './index';

/** Only the deployed entry loads the native sender's Node crypto dependencies. */
export class TrackerHubObject extends Hub {
	protected override productionSinks = () => productionTimerSinks(this.ctx.storage, this.env);
}
