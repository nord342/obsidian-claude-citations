import { App, PluginSettingTab, Setting } from "obsidian";
import type ClaudeVaultCitationsPlugin from "../main";

export class CVCSettingTab extends PluginSettingTab {
	plugin: ClaudeVaultCitationsPlugin;

	constructor(app: App, plugin: ClaudeVaultCitationsPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();

		containerEl.createEl("h2", { text: "Claude Vault Citations" });
		containerEl.createEl("p", {
			text:
				"Ask questions about your vault and get back answers with verified citations to the exact notes and passages that support each claim."
		});

		new Setting(containerEl)
			.setName("Anthropic API key")
			.setDesc("Stored locally in this vault. Get one at console.anthropic.com.")
			.addText((t) =>
				t
					.setPlaceholder("sk-ant-...")
					.setValue(this.plugin.settings.apiKey)
					.onChange(async (v) => {
						this.plugin.settings.apiKey = v.trim();
						await this.plugin.saveSettings();
					})
					.inputEl.setAttribute("type", "password")
			);

		new Setting(containerEl)
			.setName("Model")
			.setDesc("Claude model to use. Citations are supported on all current models except Haiku 3.")
			.addDropdown((d) => {
				d.addOption("claude-opus-4-7", "Opus 4.7 (highest quality)");
				d.addOption("claude-sonnet-4-6", "Sonnet 4.6 (balanced, recommended)");
				d.addOption("claude-haiku-4-5-20251001", "Haiku 4.5 (fastest, cheapest)");
				d.setValue(this.plugin.settings.model).onChange(async (v) => {
					this.plugin.settings.model = v;
					await this.plugin.saveSettings();
				});
			});

		new Setting(containerEl)
			.setName("Max response tokens")
			.setDesc("Upper bound on tokens in each reply.")
			.addText((t) =>
				t
					.setValue(String(this.plugin.settings.maxTokens))
					.onChange(async (v) => {
						const n = parseInt(v, 10);
						if (!isNaN(n) && n > 0) {
							this.plugin.settings.maxTokens = n;
							await this.plugin.saveSettings();
						}
					})
			);

		new Setting(containerEl)
			.setName("Max notes per question")
			.setDesc("How many of the top-ranked notes to send as context.")
			.addText((t) =>
				t.setValue(String(this.plugin.settings.maxNotes)).onChange(async (v) => {
					const n = parseInt(v, 10);
					if (!isNaN(n) && n > 0) {
						this.plugin.settings.maxNotes = n;
						await this.plugin.saveSettings();
					}
				})
			);

		new Setting(containerEl)
			.setName("Max characters per note")
			.setDesc("Trims very long notes before sending. 8000 ≈ 2000 tokens.")
			.addText((t) =>
				t
					.setValue(String(this.plugin.settings.maxCharsPerNote))
					.onChange(async (v) => {
						const n = parseInt(v, 10);
						if (!isNaN(n) && n > 0) {
							this.plugin.settings.maxCharsPerNote = n;
							await this.plugin.saveSettings();
						}
					})
			);

		new Setting(containerEl)
			.setName("Include folders")
			.setDesc("Comma-separated. Empty = entire vault.")
			.addText((t) =>
				t
					.setPlaceholder("notes,journal")
					.setValue(this.plugin.settings.includeFolders)
					.onChange(async (v) => {
						this.plugin.settings.includeFolders = v;
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName("Exclude folders")
			.setDesc("Comma-separated.")
			.addText((t) =>
				t
					.setValue(this.plugin.settings.excludeFolders)
					.onChange(async (v) => {
						this.plugin.settings.excludeFolders = v;
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName("Prompt caching")
			.setDesc(
				"Caches large note context so follow-up questions in the same session are cheaper and faster."
			)
			.addToggle((t) =>
				t.setValue(this.plugin.settings.enableCaching).onChange(async (v) => {
					this.plugin.settings.enableCaching = v;
					await this.plugin.saveSettings();
				})
			);

		new Setting(containerEl)
			.setName("System prompt")
			.setDesc("Instructions sent to Claude before each question.")
			.addTextArea((t) => {
				t.setValue(this.plugin.settings.systemPrompt).onChange(async (v) => {
					this.plugin.settings.systemPrompt = v;
					await this.plugin.saveSettings();
				});
				t.inputEl.rows = 4;
				t.inputEl.addClass("cvc-system-prompt");
			});
	}
}
