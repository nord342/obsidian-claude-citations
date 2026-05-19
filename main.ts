import { Plugin, WorkspaceLeaf } from "obsidian";
import { CVCSettings, DEFAULT_SETTINGS } from "./src/types";
import { CVCSettingTab } from "./src/settings";
import { CVCView, VIEW_TYPE_CVC } from "./src/view";

export default class ClaudeVaultCitationsPlugin extends Plugin {
	settings!: CVCSettings;

	async onload() {
		await this.loadSettings();

		this.registerView(VIEW_TYPE_CVC, (leaf: WorkspaceLeaf) => new CVCView(leaf, this));

		this.addRibbonIcon("quote", "Ask your vault (Claude)", () => {
			this.activateView();
		});

		this.addCommand({
			id: "open-claude-vault-citations",
			name: "Open chat",
			callback: () => this.activateView()
		});

		this.addCommand({
			id: "ask-claude-with-selection",
			name: "Ask Claude using current selection",
			editorCallback: async (editor) => {
				const sel = editor.getSelection().trim();
				if (!sel) return;
				await this.activateView();
				const view = this.getView();
				if (view) {
					view.inputEl.value = sel;
					view.inputEl.focus();
				}
			}
		});

		this.addSettingTab(new CVCSettingTab(this.app, this));
	}

	onunload() {
		// Obsidian unregisters the view automatically when the plugin unloads.
	}

	async loadSettings() {
		this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
	}

	async saveSettings() {
		await this.saveData(this.settings);
		const view = this.getView();
		if (view) view.syncSettings();
	}

	private getView(): CVCView | null {
		const leaves = this.app.workspace.getLeavesOfType(VIEW_TYPE_CVC);
		if (leaves.length === 0) return null;
		const v = leaves[0].view;
		return v instanceof CVCView ? v : null;
	}

	async activateView() {
		const { workspace } = this.app;
		let leaf = workspace.getLeavesOfType(VIEW_TYPE_CVC)[0];
		if (!leaf) {
			const right = workspace.getRightLeaf(false);
			if (!right) return;
			leaf = right;
			await leaf.setViewState({ type: VIEW_TYPE_CVC, active: true });
		}
		workspace.revealLeaf(leaf);
	}
}
