export interface PickerGroup {
	heading?: string;
	items: { id: string; label: string; quiet?: string; disabled?: boolean }[];
	/** The chosen item of this group. */
	chosen?: string;
}
