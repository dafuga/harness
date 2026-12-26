export interface Watch {
	report?: boolean;
	everyMs?: number;
	alert?: (message: string) => void;
}
