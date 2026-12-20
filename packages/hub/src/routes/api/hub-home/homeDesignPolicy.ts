import type { Actor } from 'collaboration';
import { PlansServerFactory } from '../../../lib/factories/PlansServerFactory';
import type { HomeDeps } from './homePolicy.types';

export function browseHomeDesign(url: URL, deps: HomeDeps, actor: Actor) {
	return new PlansServerFactory(deps, actor).readDesign(url);
}
