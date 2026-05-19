export interface CVCSettings {
	apiKey: string;
	model: string;
	maxTokens: number;
	maxNotes: number;
	maxCharsPerNote: number;
	includeFolders: string;
	excludeFolders: string;
	enableCaching: boolean;
	systemPrompt: string;
}

export const DEFAULT_SETTINGS: CVCSettings = {
	apiKey: "",
	model: "claude-sonnet-4-6",
	maxTokens: 2048,
	maxNotes: 12,
	maxCharsPerNote: 8000,
	includeFolders: "",
	excludeFolders: ".trash,.obsidian,templates",
	enableCaching: true,
	systemPrompt:
		"You are a research assistant answering questions about the user's Obsidian vault. " +
		"Answer concisely using only the provided notes. Cite every factual claim. " +
		"If the notes do not contain the answer, say so explicitly rather than guessing."
};

export interface ChunkRef {
	notePath: string;
	noteTitle: string;
	blockIndex: number;
	lineStart: number;
	lineEnd: number;
	text: string;
}

export interface PreparedDocument {
	notePath: string;
	noteTitle: string;
	chunks: ChunkRef[];
}

export interface CitationLocation {
	documentIndex: number;
	startBlock: number;
	endBlock: number;
	citedText: string;
}

export interface AssistantTextSegment {
	text: string;
	citations: CitationLocation[];
}

export interface ChatTurn {
	role: "user" | "assistant";
	plainText?: string;
	segments?: AssistantTextSegment[];
	documents?: PreparedDocument[];
	error?: string;
}
