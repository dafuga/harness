// @harness-uid u_w2bnm5lmqr
export interface HubEnv {
	HARNESS_GOOGLE_CLIENT_ID?: string;
	HARNESS_SESSION_SECRET?: string;
	HARNESS_PUBLIC_ORIGIN?: string;
	HARNESS_ENVIRONMENT?: 'local' | 'staging' | 'production';
	HARNESS_GITHUB_APP_ID?: string;
	HARNESS_GITHUB_PRIVATE_KEY?: string;
	HARNESS_GITHUB_CLIENT_ID?: string;
	HARNESS_GITHUB_CLIENT_SECRET?: string;
	HARNESS_COLLABORATION_OWNER?: string;
	HARNESS_COLLABORATION_REPO?: string;
	HARNESS_COLLABORATION_REPOSITORY_ID?: string;
	HARNESS_COLLABORATION_INSTALLATION_ID?: string;
	HARNESS_EMAIL_API_KEY?: string;
	HARNESS_EMAIL_FROM?: string;
	/** The relay hosts and phones connect to. With `REMOTE_HOSTS` it enables the remote host API. */
	HARNESS_RELAY_ORIGIN?: string;
	/** The canonical Hub actor ID of the one owner allowed to read or publish the Project Overview. Unset disables it. */
	HARNESS_TRACKER_OVERVIEW_OWNER_ACTOR_ID?: string;
	/**
	 * The public half of the Tracker hub's application server key, from `tracker web-push setup`.
	 * Not a secret. Unset hides browser notifications and refuses the sender.
	 */
	HARNESS_PUSH_PUBLIC_KEY?: string;
	/** Speech-to-text engine override ("soniox" | "groq" | "openai"). Defaults by configured key priority: soniox -> groq -> openai. */
	HARNESS_SPEECH_PROVIDER?: string;
	/** Project-scoped Soniox API key provisioned via Credential Vault (primary STT engine, $0.10/hr async, EN/FR/ES). */
	HARNESS_SPEECH_SONIOX_API_KEY?: string;
	/** Soniox transcription model override (defaults to stt-async-v6). */
	HARNESS_SPEECH_SONIOX_MODEL?: string;
	/** Project-scoped Groq API key provisioned via Credential Vault (ultra-cheap clip STT, $0.04/hr). */
	HARNESS_SPEECH_GROQ_API_KEY?: string;
	/** Groq Whisper model override (defaults to whisper-large-v3-turbo). */
	HARNESS_SPEECH_GROQ_MODEL?: string;
	/** Project-scoped OpenAI API key provisioned via Credential Vault for paid speech fallback. */
	HARNESS_SPEECH_OPENAI_API_KEY?: string;
	/** OpenAI transcription model override (defaults to gpt-4o-mini-transcribe). */
	HARNESS_SPEECH_OPENAI_MODEL?: string;
	/** Daily paid transcription cap in seconds per actor (defaults to 300 = 5 min/day). */
	HARNESS_SPEECH_DAILY_LIMIT_SECONDS?: string;
	/** Shared daily paid transcription cap in seconds across all non-owner accounts (defaults to 1800 = 30 min/day). */
	HARNESS_SPEECH_NON_OWNER_DAILY_LIMIT_SECONDS?: string;
	/** Set to "1" in local/staging to use deterministic mock speech fixtures; forbidden in production. */
	HARNESS_SPEECH_MOCK?: string;
	/** Shared total sealed sync storage cap in bytes across all non-owner accounts (defaults to 50 MiB). */
	HARNESS_SYNC_NON_OWNER_STORAGE_LIMIT_BYTES?: string;
	DB?: D1Database;
	CACHE?: R2Bucket;
	EVIDENCE?: R2Bucket;
	/** The relay's host objects, reachable through this binding only. */
	REMOTE_HOSTS?: DurableObjectNamespace;
	/** The relay's account sync objects: live fan-out and sign-in mailboxes of the sealed account sync. */
	ACCOUNT_SYNC?: DurableObjectNamespace;
}
