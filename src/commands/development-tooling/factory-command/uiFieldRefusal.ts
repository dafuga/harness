/** Only explicit candidate syntax checks throw this. Parser and host errors stay terminal. */
export class UnsupportedFieldUsage extends Error {}
