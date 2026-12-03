export interface HeldCheckLease {
	oid: string;
	expires: number;
}

export interface LeaseRenewalHooks {
	write: (prior: string) => HeldCheckLease;
	read: () => string | undefined;
	now?: () => number;
	log?: (message: string) => void;
}

export interface LeaseRenewalOutcome {
	held: HeldCheckLease;
	lostReason?: string;
}
