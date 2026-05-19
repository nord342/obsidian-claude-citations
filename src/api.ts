import { requestUrl, RequestUrlParam } from "obsidian";
import {
	AssistantTextSegment,
	CVCSettings,
	CitationLocation,
	ChatTurn,
	PreparedDocument
} from "./types";

interface AnthropicCitation {
	type: string;
	cited_text?: string;
	document_index: number;
	document_title?: string;
	start_block_index?: number;
	end_block_index?: number;
	start_char_index?: number;
	end_char_index?: number;
}

interface AnthropicContentBlock {
	type: string;
	text?: string;
	citations?: AnthropicCitation[];
}

interface AnthropicResponse {
	content: AnthropicContentBlock[];
	stop_reason?: string;
	usage?: { input_tokens: number; output_tokens: number };
}

export class AnthropicClient {
	private settings: CVCSettings;

	constructor(settings: CVCSettings) {
		this.settings = settings;
	}

	updateSettings(s: CVCSettings) {
		this.settings = s;
	}

	private buildDocumentBlock(doc: PreparedDocument, cacheable: boolean): object {
		const block: any = {
			type: "document",
			source: {
				type: "content",
				content: doc.chunks.map((c) => ({ type: "text", text: c.text }))
			},
			title: doc.noteTitle.slice(0, 200),
			context: `path: ${doc.notePath}`,
			citations: { enabled: true }
		};
		if (cacheable) block.cache_control = { type: "ephemeral" };
		return block;
	}

	async ask(
		userQuestion: string,
		documents: PreparedDocument[],
		history: ChatTurn[]
	): Promise<{ segments: AssistantTextSegment[]; usage?: any }> {
		if (!this.settings.apiKey) {
			throw new Error("Anthropic API key not configured. Open plugin settings to add one.");
		}

		const docBlocks: object[] = [];
		const lastIndex = documents.length - 1;
		documents.forEach((d, i) => {
			docBlocks.push(this.buildDocumentBlock(d, this.settings.enableCaching && i === lastIndex));
		});

		const historyMessages: object[] = [];
		for (const turn of history) {
			if (turn.role === "user" && turn.plainText) {
				historyMessages.push({ role: "user", content: turn.plainText });
			} else if (turn.role === "assistant" && turn.segments) {
				const txt = turn.segments.map((s) => s.text).join("");
				if (txt.trim()) historyMessages.push({ role: "assistant", content: txt });
			}
		}

		const userContent: object[] = [...docBlocks, { type: "text", text: userQuestion }];

		const body = {
			model: this.settings.model,
			max_tokens: this.settings.maxTokens,
			system: this.settings.systemPrompt,
			messages: [...historyMessages, { role: "user", content: userContent }]
		};

		const req: RequestUrlParam = {
			url: "https://api.anthropic.com/v1/messages",
			method: "POST",
			headers: {
				"content-type": "application/json",
				"x-api-key": this.settings.apiKey,
				"anthropic-version": "2023-06-01",
				"anthropic-dangerous-direct-browser-access": "true"
			},
			body: JSON.stringify(body),
			throw: false
		};

		const res = await requestUrl(req);
		if (res.status < 200 || res.status >= 300) {
			let detail = "";
			try {
				const j = res.json as any;
				detail = j?.error?.message || JSON.stringify(j);
			} catch {
				detail = res.text?.slice(0, 500) || "";
			}
			throw new Error(`Anthropic API ${res.status}: ${detail}`);
		}

		const data = res.json as AnthropicResponse;
		const segments: AssistantTextSegment[] = [];
		for (const block of data.content || []) {
			if (block.type !== "text" || typeof block.text !== "string") continue;
			const cites: CitationLocation[] = (block.citations || [])
				.filter((c) => c.type === "content_block_location")
				.map((c) => ({
					documentIndex: c.document_index,
					startBlock: c.start_block_index ?? 0,
					endBlock: c.end_block_index ?? (c.start_block_index ?? 0) + 1,
					citedText: c.cited_text || ""
				}));
			segments.push({ text: block.text, citations: cites });
		}
		return { segments, usage: data.usage };
	}
}
