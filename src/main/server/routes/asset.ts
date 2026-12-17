import type { Asset } from "../models/asset";
import AssetModel from "../models/asset";
import Directories from "../../storage/directories";
import fileTypes from "../data/allowed_file_types.json";
import fileUtil from "../utils/fileUtil";
import fs from "fs";
import { Group } from "../miniHttp";
import MovieModel from "../models/movie";
import path from "path";
import { randomBytes } from "crypto";
import { Readable } from "stream";
import { spawn } from "child_process";
import { path as ffmpegPath } from "@ffmpeg-installer/ffmpeg";
import ffprobePathObj from "ffprobe-static";
import os from "os";
import { app } from "electron";

const ffprobePath = (ffprobePathObj as any).path;
const group = new Group();
const uploadProgressMap = new Map<string, number>();

function getMediaInfo(filepath: string): Promise<any> {
	return new Promise((resolve, reject) => {
		const child = spawn(ffprobePath, ["-v", "error", "-show_entries", "format=duration", "-show_entries", "stream=width,height", "-of", "json", filepath]);
		let stdoutData = "";
		child.stdout.on("data", (chunk) => { stdoutData += chunk.toString(); });
		child.on("close", (code) => { if (code === 0) { try { resolve(JSON.parse(stdoutData)); } catch (e) { reject(e); } } else { reject(new Error(`FFprobe exited with code ${code}`)); } });
		child.on("error", (err) => { reject(err); });
	});
}
function getBundledJavaPath(): string {
	const isPackaged = typeof app !== "undefined" ? app.isPackaged : false;
	const jreParent = isPackaged ? (fs.existsSync(path.join(__dirname, "jre")) ? __dirname : process.resourcesPath) : path.join(__dirname, "../resources");
	const baseJre = path.join(jreParent, "jre", os.platform());
	const archJre = path.join(baseJre, process.arch);
	const jreRoot = fs.existsSync(archJre) ? archJre : baseJre;
	return os.platform() === "win32" ? path.join(jreRoot, "bin", "java.exe") : path.join(jreRoot, "bin", "java"); }
async function smoothTo(progressId: string, target: number, durationMs = 500) {
	const start = uploadProgressMap.get(progressId) ?? 0;
	if (target <= start) { uploadProgressMap.set(progressId, target); return; }
	const steps = 10;
	const stepTime = durationMs / steps;
	for (let i = 1; i <= steps; i++) {
		const pct = Math.round(start + (target - start) * (i / steps));
		uploadProgressMap.set(progressId, Math.min(100, pct));
		await new Promise(r => setTimeout(r, stepTime));
	}
}
group.route("GET", /^\/api\/asset\/upload\/progress\/([\w-]+)$/, (req, res) => {
	const id = req.matches[1];
	const progress = uploadProgressMap.get(id);
	if (typeof progress === "undefined") { return res.status(404).json({ progress: -1 }); }
	res.json({ progress });
});
group.route("POST", "/api_v2/asset/delete/", async (req, res) => {
	const idField = req.body.data?.id || req.body.data?.starter_id;
	if (typeof idField == "undefined") { return res.status(400).json({ status: "error", msg: "Missing required parameters" }); }
	const ids = idField.split(",");
	for (const id of ids) {
		try {
			let targetId = id;
			let asset;
			try {
				asset = AssetModel.getInfo(targetId);
			} catch (err) {
				if (err == "404" && /^[0-9]+$/.test(targetId)) {
					targetId = `${targetId}.swf`;
					asset = AssetModel.getInfo(targetId);
				} else {
					throw err;
				}
			}
			if (!asset) throw "404";
			if (asset.type == "movie") { await MovieModel.delete(targetId); } else { await AssetModel.delete(targetId); }
			console.log("Deleted asset " + targetId);
		} catch (err) {
			if (err == "404") { console.log(`Failed to delete asset ${id}`); }
			else { console.error(`Failed to delete asset ${id} ${err}`); return res.status(500).json({ status: "error", msg: "Internal server error" }); }
		}
	}
	res.json({ status: "ok" });
});
group.route("GET", "/api/asset/list", (req, res) => {
	const filter = { type: ["bg", "prop", "sound", "font"] as any as Asset["type"] };
	const list = AssetModel.list(filter, false) || [];
	res.json(list);
});
group.route("POST", "/api_v2/assets/imported", (req, res) => {
	if (!req.body.data.type) { return res.status(400).json({ msg: "Expected data.type on request body" }); }
	if (req.body.data.type == "prop") { req.body.data.subtype ||= "0"; }
	const filters: Partial<Asset> = { type: req.body.data.type };
	if (req.body.data.subtype) filters.subtype = req.body.data.subtype;
	res.json({ status: "ok", data: { xml: AssetModel.list(filters, true) } });
});
group.route("POST", "/goapi/getUserAssetsXml/", (req, res) => {
	if (req.body.type !== "char") { res.status(307).setHeader("Location", "/api_v2/assets/imported"); return res.end(); }
	else if (!req.body.themeId) { return res.status(400).end("1<error><code>malformed</code><message/></error>"); }
	let themeId: string;
	switch (req.body.themeId) {
		case "custom": themeId = "family"; break;
		case "action": case "animal": case "space": case "vietnam": themeId = "cc2"; break;
		default: themeId = req.body.themeId;
	}
	const filters: Partial<Asset> = { themeId, type: "char" };
	if (req.body.assetId && req.body.assetId !== "null") filters.id = req.body.assetId;
	res.setHeader("Content-Type", "application/xml");
	res.end(AssetModel.list(filters, true));
});
group.route("*", /^\/(assets|goapi\/getAsset)\/([\S]*)$/, (req, res) => {
	let id = req.method === "GET" ? req.matches[2] : req.body.assetId;
	if (!id) return res.status(400).end();
	try {
		const ext = path.extname(id).toLowerCase();
		const mimeTypes: Record<string, string> = { ".png": "image/png", ".jpg": "image/jpeg", ".swf": "application/x-shockwave-flash", ".mp3": "audio/mpeg" };
		const mime = mimeTypes[ext] || "application/octet-stream";
		res.writeHead(200, { "Content-Type": mime, "X-Content-Type-Options": "nosniff", "Cache-Control": "no-cache" });
		const readStream = AssetModel.load(id, false);
		readStream.pipe(res);
	} catch (e) { if (!res.writableEnded) res.status(404).end(); }
});
group.route("POST", "/api_v2/asset/get", (req, res) => {
	const id = req.body.data?.id ?? req.body.data?.starter_id;
	if (!id) { return res.status(404).json({ status: "error" }); }
	try {
		let info;
		try {
			info = AssetModel.getInfo(id);
		} catch (err) {
			if (err == "404" && /^[0-9]+$/.test(id)) {
				info = AssetModel.getInfo(`${id}.swf`);
			} else {
				throw err;
			}
		}
		const extraInfo = { share: { type: "none" }, published: "" };
		res.json({ status: "ok", data: Object.assign({}, info, extraInfo, { id }) });
	} catch (e) {
		if (e == "404") { return res.status(404).json({ status: "error" }); }
		console.error(req.parsedUrl.pathname, "failed. Error:", e);
		res.status(500).json({ status: "error" });
	}
});
group.route("POST", "/goapi/getAssetTags/", (_, r) => r.json([]));
group.route("POST", "/goapi/getLatestAssetId/", (_, r) => { r.setHeader("Content-Type", "text/html"); r.end("0"); });
group.route("POST", "/api_v2/asset/update/", (req, res) => {
	const id = req.body.data?.id ?? req.body.data?.starter_id ?? null;
	const title = req.body.data?.title ?? null;
	const tags = req.body.data?.tags ?? null;
	if (!id || title === null) { return res.status(400).json({ status: "error" }); }
	const update: Partial<Asset> = { title: title };
	if (req.body.data?.hasOwnProperty("tags")) { if (tags && String(tags).trim() !== "") { update.tags = tags; } else { update.tags = undefined; } }
	try { AssetModel.updateInfo(id, update); res.json({ status: "ok" }); }
	catch (e) {
		if (e == "404") { return res.status(404).json({ status: "error" }); }
		console.error(req.parsedUrl.pathname, "failed. Error:", e);
		res.status(500).json({ status: "error" });
	}
});
group.route("POST", "/goapi/getUserFontList/", (req, res) => {
	const apiServer = `${process.env.API_SERVER_HOST}:${process.env.API_SERVER_PORT}`;
	const fonts = (AssetModel.list({ type: "font" }, false) || []).map((f: any) => {
		const numId = f.numericId || f.id.replace(/\.swf$/g, "");
		const trayUrl = fs.existsSync(path.join(AssetModel.folder, `${numId}.png`)) ? `${apiServer}/assets/${numId}.png` : "";
		const listUrl = fs.existsSync(path.join(AssetModel.folder, `${numId}_list.png`)) ? `${apiServer}/assets/${numId}_list.png` : trayUrl;
		return { id: numId, enc_asset_id: numId, title: f.title, tags: f.tags || "", published: true, fontPath: `${apiServer}/assets/${numId}.swf`, fontCffPath: `${apiServer}/assets/${numId}.swf`, trayImage: trayUrl, listImage: listUrl };
	});
	res.json({ status: "ok", result: fonts });
});
group.route("POST", "/api/asset/upload", async (req, res) => {
	const file = req.files.import;
	if (typeof file === "undefined" || !req.body.type || !req.body.subtype) { return res.status(400).json({ msg: "Missing required parameters" }); }
	const { filepath } = file;
	const filename = path.parse(file.originalFilename).name;
	const ext = path.extname(file.originalFilename).slice(1).toLowerCase();
	if (!ext) { return res.status(400).json({ msg: "File type could not be determined" }); }
	const progressId = req.body.progressId || randomBytes(8).toString("hex");
	uploadProgressMap.set(progressId, 0);
	await smoothTo(progressId, 3, 300);
	const assetTitle = req.body.name ? path.parse(req.body.name).name : filename;
	let info: Partial<Asset> = { type: req.body.type, subtype: req.body.subtype, title: assetTitle };
	let stream: any;
	let finalExt = ext;
	const ok = info.subtype == "video" ? "video" : info.type;
	if ((fileTypes[ok] || []).indexOf(ext) < 0) { uploadProgressMap.delete(progressId); return res.status(400).json({ msg: "Invalid file type" }); }
	if (ext !== "swf" && ["webp", "tif", "tiff", "avif"].includes(ext)) {
		try {
			await smoothTo(progressId, 8, 200);
			await new Promise((resolve, reject) => {
				const child = spawn(ffmpegPath, ["-hide_banner", "-loglevel", "error", "-i", filepath, "-f", "image2pipe", "-vcodec", "png", "-"]);
				const chunks: Buffer[] = [];
				child.stdout.on("data", (chunk) => chunks.push(chunk));
				child.on("close", (code) => { if (code === 0) { stream = Readable.from(Buffer.concat(chunks)); finalExt = "png"; resolve(true); } else { reject(new Error(`FFmpeg exit code ${code}`)); } });
				child.on("error", reject);
			});
			await smoothTo(progressId, 15, 250);
		} catch { uploadProgressMap.delete(progressId); return res.status(500).json({ msg: "Conversion failed" }); }
	}
	try {
		await smoothTo(progressId, 10, 200);
		switch (info.type) {
			case "bg": {
				if (finalExt != "swf") {
					await smoothTo(progressId, 18, 200);
					await new Promise((resolve, reject) => {
						const child = spawn(ffmpegPath, ["-hide_banner", "-loglevel", "error", "-i", filepath, "-vf", "scale=1119:720:flags=bicubic,unsharp=3:3:0.5:3:3:0.0", "-f", "image2pipe", "-vcodec", "png", "-"]);
						const chunks: Buffer[] = [];
						child.stdout.on("data", (chunk) => chunks.push(chunk));
						child.on("close", (code) => { if (code === 0) { stream = Readable.from(Buffer.concat(chunks)); finalExt = "png"; resolve(true); } else { reject(new Error(`FFmpeg exit code ${code}`)); } });
						child.on("error", reject);
					});
					await smoothTo(progressId, 70, 400);
				} else {
					stream = fs.createReadStream(filepath);
					await smoothTo(progressId, 45, 300);
				}
				await smoothTo(progressId, 88, 350);
				info.id = await AssetModel.save(stream, finalExt, info);
				await smoothTo(progressId, 100, 400);
				break;
			}
			case "sound": {
				await smoothTo(progressId, 12, 200);
				const temppath = path.join(Directories.asset, `${randomBytes(16).toString("hex")}.mp3`);
				if (ext != "mp3") {
					const ffdata = await getMediaInfo(filepath);
					const durationSec = parseFloat(ffdata.format?.duration || "1") || 1;
					await new Promise<void>((resolve, reject) => {
						const args = ["-hide_banner", "-loglevel", "error", "-progress", "pipe:2", "-y", "-i", filepath, "-vn", "-c:a", "libmp3lame", "-q:a", "2", temppath];
						const child = spawn(ffmpegPath, args);
						let lastPct = 12;
						child.stderr.setEncoding("utf8");
						child.stderr.on("data", (chunk: string) => {
							const match = chunk.match(/out_time_ms=(\d+)/);
							if (match) {
								const currentSec = parseInt(match[1], 10) / 1_000_000;
								const pct = Math.min(74, Math.round(12 + (currentSec / durationSec) * 62));
								if (pct > lastPct) { lastPct = pct; uploadProgressMap.set(progressId, pct); }
							}
						});
						child.on("close", (code) => { if (code === 0) { uploadProgressMap.set(progressId, 75); resolve(); } else { reject(new Error(`FFmpeg audio conversion failed with code ${code}`)); } });
						child.on("error", reject);
					});
				} else {
					await new Promise((resolve, reject) => {
						const read = fs.createReadStream(filepath);
						const write = fs.createWriteStream(temppath);
						read.pipe(write);
						write.on("finish", resolve);
						write.on("error", reject);
						read.on("error", reject);
					});
					await smoothTo(progressId, 55, 300);
				}
				await smoothTo(progressId, 82, 250);
				const ffdata = await getMediaInfo(temppath);
				info.duration = Math.floor(parseFloat(ffdata.format.duration) * 1e3);
				await smoothTo(progressId, 90, 250);
				info.id = await AssetModel.save(temppath, "mp3", info);
				if (fs.existsSync(temppath)) fs.unlinkSync(temppath);
				await smoothTo(progressId, 100, 400);
				break;
			}
			case "prop": {
				if (info.subtype == "video") {
					const ffdata = await getMediaInfo(filepath);
					const origWidth = ffdata.streams?.[0]?.width || (ffdata.streams?.[1]?.width ?? 0);
					const origHeight = ffdata.streams?.[0]?.height || (ffdata.streams?.[1]?.height ?? 0);
					info.width = 350;
					info.height = origWidth > 0 ? (Math.floor((origHeight * 350) / origWidth) & ~1) : 0;
					const temppath = path.join(Directories.asset, `${randomBytes(16).toString("hex")}.flv`);
					await smoothTo(progressId, 12, 200);
					const durationSec = parseFloat(ffdata.format?.duration || "1") || 1;
					await new Promise<void>((resolve, reject) => {
						const args = ["-hide_banner", "-loglevel", "error", "-progress", "pipe:2", "-y", "-i", filepath, "-c:v", "flv", "-q:v", "2", temppath];
						const child = spawn(ffmpegPath, args);
						let lastPct = 12;
						child.stderr.setEncoding("utf8");
						child.stderr.on("data", (chunk: string) => {
							const match = chunk.match(/out_time_ms=(\d+)/);
							if (match) {
								const currentSec = parseInt(match[1], 10) / 1_000_000;
								const pct = Math.min(81, Math.round(12 + (currentSec / durationSec) * 69));
								if (pct > lastPct) { lastPct = pct; uploadProgressMap.set(progressId, pct); }
							}
						});
						child.on("close", (code) => { if (code === 0) { uploadProgressMap.set(progressId, 82); resolve(); } else { reject(new Error(`FFmpeg video conversion failed with code ${code}`)); } });
						child.on("error", reject);
					});
					await smoothTo(progressId, 90, 300);
					info.id = await AssetModel.save(temppath, "flv", info);
					if (fs.existsSync(temppath)) fs.unlinkSync(temppath);
					await smoothTo(progressId, 95, 250);
					const thumbPath = path.join(AssetModel.folder, info.id.slice(0, -3) + "png");
					await new Promise<void>((resolve) => {
						const child = spawn(ffmpegPath, ["-hide_banner", "-loglevel", "error", "-y", "-ss", "00:00:00", "-i", filepath, "-frames:v", "1", thumbPath]);
						child.on("close", () => resolve());
						child.on("error", () => resolve());
					});
					await smoothTo(progressId, 100, 400);
				} else {
					let { ptype } = req.body;
					info.ptype = ["placeable", "wearable", "holdable"].includes(ptype) ? ptype : "placeable";
					await smoothTo(progressId, 22, 250);
					if (!stream) { stream = fs.createReadStream(filepath); }
					if (stream instanceof fs.ReadStream) { stream.pause(); }
					await smoothTo(progressId, 65, 350);
					info.id = await AssetModel.save(stream, finalExt, info);
					await smoothTo(progressId, 100, 400);
				}
				break;
			}
			case "font": {
				if (!["ttf", "otf"].includes(ext)) {
					uploadProgressMap.delete(progressId);
					return res.status(400).json({ msg: "Only TTF and OTF fonts are supported" });
				}
				await smoothTo(progressId, 12, 200);
				const fontId = Date.now().toString() + Math.floor(Math.random() * 900 + 100);
				const className = `FontFileCustom${fontId}`;
				const fontName = assetTitle || `CustomFont${fontId}`;
				const ugcFontName = `ugc.${fontId}`;
				const tmpFontsRoot = path.join(Directories.asset, "tmp_fonts");
				const tempDir = path.join(tmpFontsRoot, fontId);
				let swfStream: fs.ReadStream | null = null;
				try {
					fs.mkdirSync(tempDir, { recursive: true });
					const fontFilePath = path.join(tempDir, `font.${ext}`);
					const asFilePath = path.join(tempDir, `${className}.as`);
					const swfFilename = `${fontId}.swf`;
					const swfOutputPath = path.join(tempDir, swfFilename);
					fs.copyFileSync(filepath, fontFilePath);
					const asSource = `package
					{
						import flash.display.Sprite;
						import flash.text.Font;

						[SWF(width="500", height="375", backgroundColor="#ffffff", frameRate="24")]
						public class ${className} extends Sprite
						{
							[Embed(source="font.${ext}",
								   fontName="${ugcFontName}",
								   mimeType="application/x-font",
								   embedAsCFF="false")]
							public static const EmbeddedFont:Class;

							public function ${className}()
							{
								super();
								Font.registerFont(EmbeddedFont);
							}

							public static function getFont():Class
							{
								return EmbeddedFont;
							}
						}
					}`;
					fs.writeFileSync(asFilePath, asSource, "utf8");
					await smoothTo(progressId, 30, 250);
					const javaPath = getBundledJavaPath();
					const flexParent = typeof app !== "undefined" && app.isPackaged ? (fs.existsSync(path.join(__dirname, "flex")) ? __dirname : process.resourcesPath) : path.join(__dirname, "../resources");
					const flexDir = path.join(flexParent, "flex");
					const mxmlcJar = path.join(flexDir, "lib", "mxmlc.jar");
					let compileProgress = 30;
					const compileTicker = setInterval(() => { if (compileProgress < 72) { compileProgress += compileProgress < 55 ? 3 : 1; uploadProgressMap.set(progressId, compileProgress); } }, 250);
					try {
						await new Promise<void>((resolve, reject) => {
							const args = [ `-Dapplication.home=${flexDir}`, "-jar", mxmlcJar, `+flexlib=${path.join(flexDir, "frameworks")}`, "-static-link-runtime-shared-libraries=true", "-output", swfOutputPath, asFilePath ];
							const child = spawn(javaPath, args, { cwd: tempDir });
							const onResClose = () => { if (!res.writableFinished && !child.killed) child.kill("SIGKILL"); };
							const onProcExit = () => { if (!child.killed) child.kill("SIGKILL"); };
							res.once("close", onResClose);
							process.once("exit", onProcExit);
							let stderr = "";
							child.stderr.on("data", d => stderr += d.toString());
							child.on("close", code => {
								res.removeListener("close", onResClose);
								process.removeListener("exit", onProcExit);
								if (code === 0) resolve();
								else reject(new Error(`mxmlc failed (${code}): ${stderr}`));
							});
							child.on("error", err => {
								res.removeListener("close", onResClose);
								process.removeListener("exit", onProcExit);
								reject(err);
							});
						});
					} catch (err) {
						uploadProgressMap.delete(progressId);
						if (!res.writableEnded) { console.error("Font compile error:", err); return res.status(500).json({ msg: "Font compilation failed" }); }
						return;
					} finally {
						clearInterval(compileTicker);
					}
					await smoothTo(progressId, 75, 250);
					swfStream = fs.createReadStream(swfOutputPath);
					(info as any).numericId = fontId;
					await AssetModel.save(swfStream, swfFilename, { ...info, type: "font", subtype: "0", title: fontName, numericId: fontId });
					const previewFilename = `${fontId}.png`;
					const previewOutPath = path.join(AssetModel.folder, previewFilename);
					const listFilename = `${fontId}_list.png`;
					const listOutPath = path.join(AssetModel.folder, listFilename);
					const safeFontPath = filepath.replace(/\\/g, "/").replace(/:/g, "\\:");
					const shortName = fontName.length > 10 ? `${fontName.slice(0, 9)}...` : fontName;
					const safeLabel = shortName.replace(/[':\\]/g, "");
					const safeFullLabel = fontName.replace(/[':\\]/g, "");
					const installerFfmpeg: string = require("@ffmpeg-installer/ffmpeg").path;
					await new Promise<void>((resolve) => {
						const child = spawn(installerFfmpeg, [ "-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "color=c=0x00000000:s=100x100:d=1,format=rgba", "-vf", [ `drawtext=fontfile='${safeFontPath}':text='Aa':fontcolor=0x555555:fontsize=50:x=(w-text_w)/2:y=10`, `drawtext=fontfile='${safeFontPath}':text='${safeLabel}':fontcolor=0x555555:fontsize=16:x=(w-text_w)/2:y=70` ].join(","), "-pix_fmt", "rgba", "-frames:v", "1", previewOutPath ]);
						child.on("close", () => resolve());
						child.on("error", () => resolve());
					});
					await new Promise<void>((resolve) => {
						const child = spawn(installerFfmpeg, [ "-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "color=c=0x00000000:s=150x22:d=1,format=rgba", "-vf", `drawtext=fontfile='${safeFontPath}':text='${safeFullLabel}':fontcolor=0x333333:fontsize=15:x=6:y=(h-text_h)/2`, "-pix_fmt", "rgba", "-frames:v", "1", listOutPath ]);
						child.on("close", () => resolve());
						child.on("error", () => resolve());
					});
					const apiServer = `${process.env.API_SERVER_HOST}:${process.env.API_SERVER_PORT}`;
					const previewUrl = fs.existsSync(previewOutPath) ? `${apiServer}/assets/${previewFilename}` : "";
					const listUrl = fs.existsSync(listOutPath) ? `${apiServer}/assets/${listFilename}` : previewUrl;
					Object.assign(info, { id: fontId, enc_asset_id: fontId, published: true, tags: "", fontPath: `${apiServer}/assets/${swfFilename}`, fontCffPath: `${apiServer}/assets/${swfFilename}`, trayImage: previewUrl, listImage: listUrl });
					await smoothTo(progressId, 100, 300);
				} finally {
					if (swfStream && !swfStream.destroyed) swfStream.destroy();
					try {
						if (fs.existsSync(tempDir)) {
							for (const f of fs.readdirSync(tempDir)) { fs.unlinkSync(path.join(tempDir, f)); }
							fs.rmdirSync(tempDir);
						}
						if (fs.existsSync(tmpFontsRoot) && fs.readdirSync(tmpFontsRoot).length === 0) fs.rmdirSync(tmpFontsRoot);
					} catch (e) {
						console.error("tmp_fonts cleanup error:", e);
					}
				}
				break;
			}
			default: {
				uploadProgressMap.delete(progressId);
				return res.status(400).json({ msg: "Invalid asset type" });
			}
		}
		if (!uploadProgressMap.has(progressId) || (uploadProgressMap.get(progressId) ?? 0) < 100) { uploadProgressMap.set(progressId, 100); }
		setTimeout(() => uploadProgressMap.delete(progressId), 5000);
		res.json(info);
	} catch (e) {
		uploadProgressMap.delete(progressId);
		console.error(req.parsedUrl.pathname, "failed. Error:", e);
		res.status(500).json({ status: "error" });
	}
});
group.route("POST", "/goapi/saveSound/", async (req, res) => {
	const isRecord = !!req.body.bytes;
	let filepath: string;
	let ext: string;
	let stream: any;
	if (isRecord) {
		ext = "ogg";
		filepath = path.join(Directories.asset, `${randomBytes(16).toString("hex")}.${ext}`);
		const buffer = Buffer.from(req.body.bytes, "base64");
		fs.writeFileSync(filepath, buffer);
	} else {
		filepath = req.files.Filedata.filepath;
		ext = path.extname(req.files.Filedata.originalFilename || filepath).slice(1).toLowerCase();
		if (!ext) { return res.status(400).json({ msg: "File type could not be determined" }); }
	}
	const info: Partial<Asset> = { type: "sound", subtype: req.body.subtype, title: req.body.title };
	try {
		let tempToUnlink: string | null = null;
		if (ext != "mp3") {
			stream = await fileUtil.convertToMp3(filepath, ext);
			const temppath = path.join(Directories.asset, `${randomBytes(16).toString("hex")}.mp3`);
			tempToUnlink = temppath;
			const writeStream = fs.createWriteStream(temppath);
			await new Promise((resolve, reject) => { stream.pipe(writeStream).on("finish", resolve).on("error", reject); });
			if (isRecord && fs.existsSync(filepath)) fs.unlinkSync(filepath);
			filepath = temppath;
		}
		const ffdata = await getMediaInfo(filepath);
		const duration = Math.floor(parseFloat(ffdata.format.duration) * 1e3);
		const meta = { duration, type: "sound", subtype: info.subtype || "Voiceover", title: info.title || "Microphone recording" };
		const id = await AssetModel.save(filepath, "mp3", meta);
		if (tempToUnlink && fs.existsSync(tempToUnlink)) { fs.unlinkSync(tempToUnlink); }
		if (isRecord && ext == "mp3" && fs.existsSync(filepath)) { fs.unlinkSync(filepath); }
		const safeTitle = (meta.title || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
		const responseXml = `<asset><id>${id}</id><enc_asset_id>${id}</enc_asset_id><type>sound</type><subtype>voiceover</subtype><title>${safeTitle}</title><published>1</published><tags>speech</tags><duration>${duration}</duration><downloadtype>progressive</downloadtype><file>${id}</file></asset>`;
		res.setHeader("Content-Type", "text/html; charset=UTF-8");
		res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
		res.setHeader("Pragma", "no-cache");
		res.setHeader("Expires", "0");
		res.setHeader("Surrogate-Control", "content=\"no-store\"");
		res.end(`0${responseXml}`);
	} catch (e) {
		console.error("Microphone save post-processing error:", e);
		if (fs.existsSync(filepath)) fs.unlinkSync(filepath);
		res.end(`1<error><code>ERR_ASSET_500</code><message>Microphone processing failed</message></error>`);
	}
});

export default group;
