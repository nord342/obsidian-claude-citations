import { ItemView, MarkdownRenderer, Notice, TFile, WorkspaceLeaf } from "obsidian";
import type ClaudeVaultCitationsPlugin from "../main";
import { AnthropicClient } from "./api";
import { VaultSearcher } from "./vault";
import {
	AssistantTextSegment,
	ChatTurn,
	CitationLocation,
	PreparedDocument
} from "./types";

export const VIEW_TYPE_CVC = "claude-vault-citations-view";

export class CVCView extends ItemView {
	plugin: ClaudeVaultCitationsPlugin;
	client: AnthropicClient;
	searcher: VaultSearcher;
	turns: ChatTurn[] = [];
	chatEl!: HTMLElement;
	inputEl!: HTMLTextAreaElement;
	sendBtn!: HTMLButtonElement;
	statusEl!: HTMLElement;
	busy = false;

	constructor(leaf: WorkspaceLeaf, plugin: ClaudeVaultCitationsPlugin) {
		super(leaf);
		this.plugin = plugin;
		this.client = new AnthropicClient(plugin.settings);
		this.searcher = new VaultSearcher(plugin.app);
	}

	getViewType(): string {
		return VIEW_TYPE_CVC;
	}

	getDisplayText(): string {
		return "Claude Vault Citations";
	}

	getIcon(): string {
		return "quote";
	}

	async onOpen() {
		const root = this.containerEl.children[1];
		root.empty();
		root.addClass("cvc-root");

		const header = root.createDiv({ cls: "cvc-header" });
		header.createEl("h3", { text: "Ask your vault" });
		const clearBtn = header.createEl("button", { text: "Clear", cls: "cvc-clear-btn" });
		clearBtn.onclick = () => {
			this.turns = [];
			this.renderChat();
		};

		this.chatEl = root.createDiv({ cls: "cvc-chat" });

		this.statusEl = root.createDiv({ cls: "cvc-status" });

		const inputWrap = root.createDiv({ cls: "cvc-input-wrap" });
		this.inputEl = inputWrap.createEl("textarea", {
			cls: "cvc-input",
			attr: { placeholder: "Ask a question about your vault…", rows: "3" }
		}) as HTMLTextAreaElement;
		this.sendBtn = inputWrap.createEl("button", { text: "Ask", cls: "cvc-send-btn" });
		this.sendBtn.onclick = () => this.send();
		this.inputEl.addEventListener("keydown", (e) => {
			if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
				e.preventDefault();
				this.send();
			}
		});

		this.renderChat();
	}

	async onClose() {
		// no-op
	}

	syncSettings() {
		this.client.updateSettings(this.plugin.settings);
	}

	private setStatus(text: string) {
		this.statusEl.setText(text);
	}

	private setBusy(b: boolean) {
		this.busy = b;
		this.sendBtn.disabled = b;
		this.inputEl.disabled = b;
		this.sendBtn.setText(b ? "Thinking…" : "Ask");
	}

	async send() {
		if (this.busy) return;
		const q = this.inputEl.value.trim();
		if (!q) return;
		if (!this.plugin.settings.apiKey) {
			new Notice("Set your Anthropic API key in plugin settings first.");
			return;
		}
		this.inputEl.value = "";

		this.turns.push({ role: "user", plainText: q });
		this.renderChat();
		this.setBusy(true);
		this.setStatus("Searching vault…");

		try {
			const files = await this.searcher.findRelevantNotes(q, this.plugin.settings);
			if (files.length === 0) {
				this.turns.push({
					role: "assistant",
					segments: [
						{
							text:
								"No notes matched your question. Try different keywords, or widen the include/exclude folder filters in settings.",
							citations: []
						}
					]
				});
				this.renderChat();
				this.setStatus("");
				this.setBusy(false);
				return;
			}

			this.setStatus(`Preparing ${files.length} note${files.length === 1 ? "" : "s"}…`);
			const docs: PreparedDocument[] = [];
			for (const f of files) {
				docs.push(await this.searcher.prepareDocument(f, this.plugin.settings));
			}

			this.setStatus("Asking Claude…");
			const priorHistory = this.turns.slice(0, -1);
			const { segments, usage } = await this.client.ask(q, docs, priorHistory);

			this.turns.push({ role: "assistant", segments, documents: docs });
			this.renderChat();
			const tokenInfo = usage
				? `${usage.input_tokens} in / ${usage.output_tokens} out tokens`
				: "";
			this.setStatus(`${files.length} notes · ${tokenInfo}`);
		} catch (err: any) {
			const msg = err?.message || String(err);
			this.turns.push({ role: "assistant", error: msg });
			this.renderChat();
			this.setStatus("");
			new Notice(`Claude Vault Citations: ${msg}`);
		} finally {
			this.setBusy(false);
		}
	}

	private renderChat() {
		this.chatEl.empty();

		if (this.turns.length === 0) {
			const empty = this.chatEl.createDiv({ cls: "cvc-empty" });
			empty.createEl("p", { text: "Ask anything about your vault." });
			empty.createEl("p", {
				cls: "cvc-empty-sub",
				text:
					"Every claim in the answer will link back to the exact notes and passages that support it."
			});
			return;
		}

		for (const turn of this.turns) {
			const turnEl = this.chatEl.createDiv({ cls: `cvc-turn cvc-${turn.role}` });
			if (turn.role === "user") {
				turnEl.createDiv({ cls: "cvc-role", text: "You" });
				turnEl.createDiv({ cls: "cvc-body", text: turn.plainText || "" });
			} else {
				turnEl.createDiv({ cls: "cvc-role", text: "Claude" });
				const body = turnEl.createDiv({ cls: "cvc-body" });
				if (turn.error) {
					body.addClass("cvc-error");
					body.setText(turn.error);
					continue;
				}
				if (turn.segments) {
					this.renderSegments(body, turn.segments, turn.documents || []);
				}
				if (turn.documents && turn.documents.length > 0) {
					const sources = turnEl.createDiv({ cls: "cvc-sources" });
					sources.createEl("div", { cls: "cvc-sources-label", text: "Notes consulted:" });
					const list = sources.createEl("ul");
					for (const d of turn.documents) {
						const li = list.createEl("li");
						const a = li.createEl("a", { text: d.noteTitle, cls: "cvc-source-link" });
						a.onclick = (e) => {
							e.preventDefault();
							this.openNote(d.notePath);
						};
					}
				}
			}
		}
		this.chatEl.scrollTop = this.chatEl.scrollHeight;
	}

	private renderSegments(
		container: HTMLElement,
		segments: AssistantTextSegment[],
		documents: PreparedDocument[]
	) {
		for (const seg of segments) {
			const span = container.createSpan({ cls: "cvc-seg" });
			span.appendText(seg.text);
			for (const cit of seg.citations) {
				const pill = span.createEl("a", { cls: "cvc-cite", text: this.citeLabel(cit, documents) });
				pill.setAttr("title", cit.citedText || "");
				pill.setAttr("aria-label", cit.citedText || "");
				pill.onclick = (e) => {
					e.preventDefault();
					this.openCitation(cit, documents);
				};
			}
		}
	}

	private citeLabel(cit: CitationLocation, documents: PreparedDocument[]): string {
		const doc = documents[cit.documentIndex];
		if (!doc) return `[${cit.documentIndex + 1}]`;
		return `[${doc.noteTitle}]`;
	}

	private async openNote(path: string, line?: number) {
		const file = this.plugin.app.vault.getAbstractFileByPath(path);
		if (!(file instanceof TFile)) {
			new Notice(`Note not found: ${path}`);
			return;
		}
		const leaf = this.plugin.app.workspace.getLeaf(false);
		await leaf.openFile(file);
		if (typeof line === "number") {
			const view = leaf.view as any;
			if (view?.editor) {
				const editor = view.editor;
				const target = Math.max(0, line - 1);
				editor.setCursor({ line: target, ch: 0 });
				editor.scrollIntoView({ from: { line: target, ch: 0 }, to: { line: target, ch: 0 } }, true);
			}
		}
	}

	private async openCitation(cit: CitationLocation, documents: PreparedDocument[]) {
		const doc = documents[cit.documentIndex];
		if (!doc) return;
		const chunk = doc.chunks[cit.startBlock];
		const line = chunk?.lineStart;
		await this.openNote(doc.notePath, line);
	}
}
