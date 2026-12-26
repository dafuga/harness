import type { RemoteBrowserStatus } from '../../../../packages/remote/src/models/networking-security/RemoteBrowser.types';
import type {
	PrivateBrowserHolder,
	PrivateBrowserStreamConfig
} from '../PrivateBrowserStreamService.types';
import type { PageControl } from './PageControl';

export type Page = Awaited<ReturnType<PrivateBrowserStreamConfig['view']['status']>>;

export type Details = (
	config: PrivateBrowserStreamConfig,
	control: PageControl,
	viewer: { at: PrivateBrowserHolder; page?: Page }
) => Partial<RemoteBrowserStatus>;
