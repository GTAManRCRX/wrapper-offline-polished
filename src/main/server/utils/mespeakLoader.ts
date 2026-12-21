import path from "path";
import fs from "fs";
import vm from "vm";

const baseDir = fs.existsSync(path.join(__dirname, "mespeak")) ? path.join(__dirname, "mespeak") : path.join(process.cwd(), "mespeak");
const globalEnv: any = Object.assign(global, { self: global, window: global, location: { href: "file:///" }, navigator: { userAgent: "" }, addEventListener: () => {}, document: { createElement: () => ({ canPlayType: () => "" }), getElementsByTagName: () => [], addEventListener: () => {} } });
globalEnv.XMLHttpRequest = function () { let filePath = ""; return { open: (_method: string, url: string) => { filePath = url.startsWith("file://") ? new URL(url).pathname : url; }, overrideMimeType: () => {}, send() { this.status = 200; this.readyState = 4; this.responseText = fs.readFileSync(decodeURIComponent(filePath), "utf8"); this.onreadystatechange?.(); this.onload?.(); } }; };

const meSpeak = vm.runInThisContext(fs.readFileSync(path.join(baseDir, "mespeak.js"), "utf8") + "; meSpeak;");
meSpeak.loadConfig(path.join(baseDir, "mespeak_config.json"));
meSpeak.loadVoice(path.join(baseDir, "voices", "en", "en.json"));

export function speakMeSpeak(voiceArg: string, text: string): Buffer {
	const [voiceFile, variant] = voiceArg.split("+");
	const voiceId = voiceFile.replace(/^en\//, "");
	if (!meSpeak.isVoiceLoaded(voiceId)) meSpeak.loadVoice(path.join(baseDir, "voices", ...voiceFile.split("/")) + ".json");
	const cleanText = voiceId === "hu" ? text.toLowerCase().replace(/[őű]/g, (char) => ({ "ő": "\xF5", "ű": "\xFB" }[char]!)) : text;
	return Buffer.from(meSpeak.speak(cleanText, { voice: voiceId, rawdata: true, ...(variant ? { variant } : {}) }));
}


