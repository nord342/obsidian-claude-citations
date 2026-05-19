import { App, TFile } from "obsidian";
import { ChunkRef, PreparedDocument, CVCSettings } from "./types";

const STOPWORDS = new Set([
	"a","an","the","and","or","but","if","then","else","of","to","in","on","at","for","with","by",
	"is","are","was","were","be","been","being","have","has","had","do","does","did","will","would",
	"could","should","may","might","can","this","that","these","those","i","you","he","she","it","we",
	"they","them","my","your","his","her","its","our","their","what","which","who","whom","whose",
	"how","when","where","why","not","no","so","up","down","out","over","under","again","just","also"
]);

function tokenize(text: string): string[] {
	return text
		.toLowerCase()
		.replace(/```[\s\S]*?```/g, " ")
		.replace(/`[^`]*`/g, " ")
		.replace(/[^a-z0-9\s]+/g, " ")
		.split(/\s+/)
		.filter((t) => t.length > 1 && !STOPWORDS.has(t));
}

function passesFolderFilter(path: string, settings: CVCSettings): boolean {
	const includes = settings.includeFolders
		.split(",")
		.map((s) => s.trim())
		.filter(Boolean);
	const excludes = settings.excludeFolders
		.split(",")
		.map((s) => s.trim())
		.filter(Boolean);
	const lower = path.toLowerCase();
	for (const ex of excludes) {
		if (lower.startsWith(ex.toLowerCase() + "/") || lower === ex.toLowerCase()) return false;
		if (lower.includes("/" + ex.toLowerCase() + "/")) return false;
	}
	if (includes.length === 0) return true;
	for (const inc of includes) {
		if (lower.startsWith(inc.toLowerCase() + "/") || lower === inc.toLowerCase()) return true;
	}
	return false;
}

export class VaultSearcher {
	private app: App;

	constructor(app: App) {
		this.app = app;
	}

	private getCandidateFiles(settings: CVCSettings): TFile[] {
		return this.app.vault
			.getMarkdownFiles()
			.filter((f) => passesFolderFilter(f.path, settings));
	}

	async findRelevantNotes(query: string, settings: CVCSettings): Promise<TFile[]> {
		const files = this.getCandidateFiles(settings);
		const qTokens = tokenize(query);
		if (qTokens.length === 0) return files.slice(0, settings.maxNotes);
		const qSet = new Set(qTokens);

		// Build IDF on the fly (small enough for typical vaults; could be cached).
		const N = files.length || 1;
		const df = new Map<string, number>();
		const docTokens: Map<string, string[]> = new Map();

		for (const f of files) {
			let content = "";
			try {
				content = await this.app.vault.cachedRead(f);
			} catch (e) {
				continue;
			}
			const toks = tokenize(f.basename + " " + content);
			docTokens.set(f.path, toks);
			const seen = new Set<string>();
			for (const t of toks) {
				if (qSet.has(t) && !seen.has(t)) {
					seen.add(t);
					df.set(t, (df.get(t) || 0) + 1);
				}
			}
		}

		const idf = new Map<string, number>();
		for (const t of qSet) {
			const dfi = df.get(t) || 0;
			idf.set(t, Math.log(1 + (N - dfi + 0.5) / (dfi + 0.5)));
		}

		// BM25
		const k1 = 1.5;
		const b = 0.75;
		const avgdl =
			Array.from(docTokens.values()).reduce((a, v) => a + v.length, 0) /
			Math.max(1, docTokens.size);

		const scores: { file: TFile; score: number }[] = [];
		for (const f of files) {
			const toks = docTokens.get(f.path);
			if (!toks || toks.length === 0) continue;
			const tf = new Map<string, number>();
			for (const t of toks) if (qSet.has(t)) tf.set(t, (tf.get(t) || 0) + 1);
			let score = 0;
			for (const t of qSet) {
				const f_qd = tf.get(t) || 0;
				if (f_qd === 0) continue;
				const numer = f_qd * (k1 + 1);
				const denom = f_qd + k1 * (1 - b + (b * toks.length) / avgdl);
				score += (idf.get(t) || 0) * (numer / denom);
			}
			// Title boost
			const titleToks = tokenize(f.basename);
			for (const t of titleToks) if (qSet.has(t)) score += 1.5;
			if (score > 0) scores.push({ file: f, score });
		}

		scores.sort((a, b) => b.score - a.score);
		return scores.slice(0, settings.maxNotes).map((s) => s.file);
	}

	async prepareDocument(file: TFile, settings: CVCSettings): Promise<PreparedDocument> {
		const raw = await this.app.vault.cachedRead(file);
		const lines = raw.split("\n");
		const chunks: ChunkRef[] = [];

		let buf: string[] = [];
		let bufStartLine = 1;
		const flush = (endLine: number) => {
			const text = buf.join("\n").trim();
			if (text.length > 0) {
				chunks.push({
					notePath: file.path,
					noteTitle: file.basename,
					blockIndex: chunks.length,
					lineStart: bufStartLine,
					lineEnd: endLine,
					text
				});
			}
			buf = [];
		};

		let inFence = false;
		for (let i = 0; i < lines.length; i++) {
			const line = lines[i];
			if (line.startsWith("```")) {
				inFence = !inFence;
				buf.push(line);
				continue;
			}
			if (!inFence && line.trim() === "") {
				flush(i); // 1-indexed end line = i (exclusive of blank)
				bufStartLine = i + 2;
			} else {
				if (buf.length === 0) bufStartLine = i + 1;
				buf.push(line);
			}
		}
		flush(lines.length);

		// Enforce per-note size budget by trimming least-likely chunks (just truncate tail).
		let total = 0;
		const kept: ChunkRef[] = [];
		for (const c of chunks) {
			if (total + c.text.length > settings.maxCharsPerNote) break;
			total += c.text.length;
			kept.push({ ...c, blockIndex: kept.length });
		}

		return {
			notePath: file.path,
			noteTitle: file.basename,
			chunks: kept.length > 0 ? kept : chunks.slice(0, 1)
		};
	}
}
