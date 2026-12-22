/** What a row sets: a switch for true or false, else choices side by side or a list. */
export interface ListRowControl {
	/** Null when it could not be read; the row then says so. */
	value: boolean | string | null;
	options?: { value: string; label: string }[];
	as?: 'choices' | 'select';
	id?: string;
	/** Said in place of a value that is missing. */
	status?: string;
	disabled?: boolean;
	changed?: (value: string | boolean) => void;
}

/** Why there is nothing to show yet. */
export interface ListNotice {
	loading?: boolean;
	error?: string;
	retry?: () => void;
}
