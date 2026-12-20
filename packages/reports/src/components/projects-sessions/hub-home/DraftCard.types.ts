// @harness-uid u_draftcardtyp
import type { HomeOutgoingActions, HomeOutgoingDraft } from './hubHomeOutgoingDraft.types';

export interface DraftCardProps {
	draft: HomeOutgoingDraft;
	send: HomeOutgoingActions['send'];
	discard: HomeOutgoingActions['discard'];
	edit?: HomeOutgoingActions['edit'];
	onCopy?: (text: string) => void | Promise<void>;
	editedByUser?: boolean;
}
