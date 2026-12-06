import type { PrivateBrowserPhoneOffer } from '../../../src/services/execution-runtimes/PrivateBrowserPhoneService.types';

/** What the offer route answers while an offer is active. */
export interface SignedOffer {
	offer: PrivateBrowserPhoneOffer;
	signature: string;
}
