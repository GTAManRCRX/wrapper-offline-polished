import path from "path";
import fs from "fs";
import vm from "vm";

const baseDir = fs.existsSync(path.join(__dirname, "mespeak")) ? path.join(__dirname, "mespeak") : path.join(process.cwd(), "mespeak");
const globalEnv: any = Object.assign(global, { self: global, window: global, location: { href: "file:///" }, navigator: { userAgent: "" }, addEventListener: () => {}, document: { createElement: () => ({ canPlayType: () => "" }), getElementsByTagName: () => [], addEventListener: () => {} } });
const fileCache = new Map<string, string>();
globalEnv.XMLHttpRequest = function () { let filePath = ""; return { open: (_method: string, url: string) => { filePath = decodeURIComponent(url.startsWith("file://") ? new URL(url).pathname : url); }, overrideMimeType: () => {}, send() { this.status = 200; this.readyState = 4; this.responseText = fileCache.get(filePath) ?? fileCache.set(filePath, fs.readFileSync(filePath, "utf8")).get(filePath)!; this.onreadystatechange?.(); this.onload?.(); } }; };

const mespeakCode = fs.readFileSync(path.join(baseDir, "mespeak.js"), "utf8") + "; meSpeak;";
const loadedVoices = new Set<string>(["en/en"]);
let callCount = 0;
let meSpeak: any;

function initMeSpeak() {
	meSpeak = vm.runInNewContext(mespeakCode, globalEnv);
	meSpeak.loadConfig(path.join(baseDir, "mespeak_config.json"));
	for (const v of loadedVoices) meSpeak.loadVoice(path.join(baseDir, "voices", ...v.split("/")) + ".json");
	callCount = 0;
}
initMeSpeak();

const charMaps: Record<string, Record<string, string>> = {
	latin2: { "ő": "\xF5", "ű": "\xFB", "ą": "\xB1", "ć": "\xE6", "ę": "\xEA", "ł": "\xB3", "ń": "\xF1", "ś": "\xB6", "ź": "\xBC", "ż": "\xBF", "č": "\xE8", "ď": "\xEF", "ě": "\xEC", "ľ": "\xB5", "ĺ": "\xE5", "ň": "\xF2", "ŕ": "\xE0", "ř": "\xF8", "š": "\xB9", "ť": "\xBB", "ů": "\xF9", "ž": "\xBE" },
	ro: { "ă": "\xC4\x83", "ș": "\xC8\x99", "ş": "\xC8\x99", "ț": "\xC8\x9B", "ţ": "\xC8\x9B" },
	lv: { "ā": "\xE0", "č": "\xE8", "ē": "\xE7", "ģ": "\xEC", "ī": "\xEE", "ķ": "\xED", "ļ": "\xEF", "ņ": "\xF2", "š": "\xF0", "ū": "\xFB", "ž": "\xFE" },
	tr: { "ğ": "\xF0", "ı": "\xFD", "ş": "\xFE" },
	eo: { "ĉ": "\xE6", "ĝ": "\xF8", "ĥ": "\xB6", "ĵ": "\xBC", "ŝ": "\xFE", "ŭ": "\xFD" },
	el: { "ά": "\xDC", "έ": "\xDD", "ή": "\xDE", "ί": "\xDF", "ϊ": "\xFA", "ΐ": "\xC0", "ό": "\xFC", "ύ": "\xFD", "ϋ": "\xFB", "ΰ": "\xE0", "ώ": "\xFE", "α": "\xE1", "β": "\xE2", "γ": "\xE3", "δ": "\xE4", "ε": "\xE5", "ζ": "\xE6", "η": "\xE7", "θ": "\xE8", "ι": "\xE9", "κ": "\xEA", "λ": "\xEB", "μ": "\xEC", "ν": "\xED", "ξ": "\xEE", "ο": "\xEF", "π": "\xF0", "ρ": "\xF1", "ς": "\xF2", "σ": "\xF3", "τ": "\xF4", "υ": "\xF5", "φ": "\xF6", "χ": "\xF7", "ψ": "\xF8", "ω": "\xF9" }
};
const langToMap: Record<string, string> = { hu: "latin2", pl: "latin2", cs: "latin2", sk: "latin2", ro: "ro", lv: "lv", tr: "tr", eo: "eo", el: "el" };

export function speakMeSpeak(voiceArg: string, text: string): Buffer {
	if (++callCount >= 80) initMeSpeak();
	const [voiceFile, variant] = voiceArg.split("+");
	const voiceId = voiceFile.replace(/^en\//, "");
	if (!meSpeak.isVoiceLoaded(voiceId)) { loadedVoices.add(voiceFile); meSpeak.loadVoice(path.join(baseDir, "voices", ...voiceFile.split("/")) + ".json"); }
	const mapKey = langToMap[voiceId];
	const normalized = voiceId === "tr" ? text.replace(/İ/g, "i").replace(/I/g, "ı").toLowerCase() : text.toLowerCase();
	const cleanText = voiceId === "fr" ? text.replace(/œ/gi, "oe").replace(/Ÿ/g, "ÿ") : mapKey ? normalized.replace(/[^\x00-\xFF]/g, (char) => charMaps[mapKey][char] ?? char) : text;
	return Buffer.from(meSpeak.speak(cleanText, { voice: voiceId, rawdata: true, ...(variant ? { variant } : {}) }));
}
