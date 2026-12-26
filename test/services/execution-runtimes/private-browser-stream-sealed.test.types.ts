import type { RemoteBrowserFrame } from '../../../packages/remote/src/models/networking-security/RemoteBrowser.types';
import type { Answer } from '../../support/privateBrowserStream';

export interface Sealed {
	type: string;
	id: string;
	ok: boolean;
	value: Answer & { frame: RemoteBrowserFrame | null; epoch: string; sequence: number };
}
