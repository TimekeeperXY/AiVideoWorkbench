import { createServer } from "node:http";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { execFile } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const distDir = path.join(rootDir, "dist");
const storageDir = path.join(rootDir, "storage");
const localFfmpegPath = path.join(
  rootDir,
  "tools",
  "ffmpeg",
  "ffmpeg-8.1.1-essentials_build",
  "bin",
  "ffmpeg.exe"
);
const localFfprobePath = path.join(
  rootDir,
  "tools",
  "ffmpeg",
  "ffmpeg-8.1.1-essentials_build",
  "bin",
  "ffprobe.exe"
);
const localWhisperModelPath = path.join(rootDir, "models", "faster-whisper-large-v3");
const localWhisperPythonPath = path.join(rootDir, ".venv-whisper", "Scripts", "python.exe");
const port = Number(process.env.PORT || 5180);

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".mp4": "video/mp4",
  ".srt": "text/plain; charset=utf-8",
};

function execFileAsync(file, args, options = {}) {
  return new Promise((resolve, reject) => {
    execFile(file, args, options, (error, stdout, stderr) => {
      if (error) {
        error.message = `${error.message}\n${stderr || stdout || ""}`.trim();
        reject(error);
        return;
      }
      resolve({ stdout, stderr });
    });
  });
}

function createId(prefix = "project") {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
}

function safeSegment(value) {
  return String(value || "").replace(/[^a-zA-Z0-9._-]/g, "-");
}

function projectDir(projectId) {
  return path.join(storageDir, safeSegment(projectId));
}

async function ensureProject(projectId) {
  const id = projectId ? safeSegment(projectId) : createId();
  const dir = projectDir(id);
  await mkdir(path.join(dir, "assets"), { recursive: true });
  return { id, dir };
}

function publicProjectUrl(projectId, filename) {
  return `/projects/${safeSegment(projectId)}/${filename.replaceAll("\\", "/")}`;
}

function resolveFfmpeg(settings) {
  return settings?.ffmpegPath || (existsSync(localFfmpegPath) ? localFfmpegPath : "ffmpeg");
}

function resolveFfprobe(settings) {
  if (settings?.ffprobePath) {
    return settings.ffprobePath;
  }
  if (existsSync(localFfprobePath)) {
    return localFfprobePath;
  }
  const configuredFfmpeg = settings?.ffmpegPath;
  if (configuredFfmpeg) {
    const probeCandidate = path.join(path.dirname(configuredFfmpeg), "ffprobe.exe");
    if (existsSync(probeCandidate)) {
      return probeCandidate;
    }
  }
  return "ffprobe";
}

async function saveProjectSnapshot(projectId, patch) {
  const { id, dir } = await ensureProject(projectId);
  const file = path.join(dir, "project.json");
  let previous = {};
  if (existsSync(file)) {
    try {
      previous = JSON.parse(await readFile(file, "utf-8"));
    } catch {
      previous = {};
    }
  }
  const next = {
    ...previous,
    ...patch,
    projectId: id,
    updatedAt: new Date().toISOString(),
  };
  await writeFile(file, JSON.stringify(next, null, 2), "utf-8");
  return { projectId: id, project: next, projectUrl: publicProjectUrl(id, "project.json") };
}

function sendJson(res, status, payload) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  });
  res.end(JSON.stringify(payload));
}

async function readJson(req) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString("utf-8");
  return raw ? JSON.parse(raw) : {};
}

function normalizeOpenAiBaseUrl(baseUrl) {
  const trimmed = String(baseUrl || "").trim().replace(/\/+$/, "");
  if (!trimmed) {
    throw new Error("Base URL is required");
  }
  return trimmed.endsWith("/v1") ? trimmed : `${trimmed}/v1`;
}

async function callOpenAiCompatible(settings, messages, options = {}) {
  const baseUrl = normalizeOpenAiBaseUrl(settings.baseUrl);
  const model = String(settings.modelName || "").trim();
  if (!model) {
    throw new Error("Model name is required");
  }

  const endpoint = `${baseUrl}/chat/completions`;
  let response;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 180_000);
  try {
    response = await fetch(endpoint, {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${settings.apiKey || "local-key"}`,
      },
      body: JSON.stringify({
        model,
        messages,
        temperature: options.temperature ?? 0.7,
        max_tokens: options.maxTokens ?? 2500,
        response_format: options.responseFormat,
      }),
    });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error(
        `模型服务响应超时：${endpoint}。请换用更快的模型，或检查当前模型是否正在加载。`
      );
    }
    throw new Error(
      `无法连接模型服务：${endpoint}。请检查“模型与素材源设置”里的 Base URL 是否正确，以及本地模型服务是否已启动。原始错误：${
        error instanceof Error ? error.message : String(error)
      }`
    );
  } finally {
    clearTimeout(timeout);
  }

  const text = await response.text();
  if (!response.ok) {
    throw new Error(`LLM request failed ${response.status}: ${text.slice(0, 500)}`);
  }

  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(`LLM returned non-JSON response: ${text.slice(0, 300)}`);
  }

  return normalizeModelContent(data).replace(/<think\b[^>]*>.*?<\/think>/gis, "").trim();
}

function extractFinalFromReasoning(reasoning) {
  if (!reasoning || typeof reasoning !== "string") {
    return "";
  }

  const markers = [
    "Revised Final:",
    "Final Draft:",
    "Final Script:",
    "Final Output:",
    "Final Answer:",
    "Construct Final Output:",
    "Output:",
    "最终输出：",
    "最终答案：",
  ];
  for (const marker of markers) {
    const index = reasoning.lastIndexOf(marker);
    if (index >= 0) {
      const candidate = reasoning.slice(index + marker.length).trim();
      if (candidate) {
        return candidate.replace(/^["'`]+|["'`]+$/g, "").trim();
      }
    }
  }

  const lines = reasoning
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .filter(
      (line) =>
        !/^(Thinking Process|Analyze|Determine|Draft|Verify|Final Check|Construct)/i.test(
          line
        )
    )
    .filter((line) => !/^\d+\./.test(line))
    .filter((line) => !line.startsWith("*"));
  return lines.at(-1) || "";
}

function normalizeModelContent(data) {
  const message = data?.choices?.[0]?.message;
  const content = message?.content;
  const fallback = extractFinalFromReasoning(message?.reasoning_content);
  if (content && typeof content === "string" && content.trim()) {
    const trimmed = content.trim();
    const markerOnly = /^(Revised Final|Final Draft|Final Script|Final Output|Final Answer)\s*:?\s*$/i.test(
      trimmed
    );
    if (!markerOnly && trimmed.length > 8) {
      return trimmed;
    }
    if (fallback) {
      return fallback;
    }
    return trimmed;
  }

  if (fallback) {
    return fallback;
  }

  if (message?.reasoning_content) {
    throw new Error(
      "模型只返回了 reasoning_content，正文 content 为空，且无法提取最终答案。请在设置里换用非推理模型。"
    );
  }
  throw new Error("模型返回正文为空");
}

function extractJsonArray(text) {
  const cleaned = text.trim().replace(/^```(?:json)?/i, "").replace(/```$/i, "").trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const match = cleaned.match(/\[[\s\S]*\]/);
    if (!match) {
      throw new Error("Could not find a JSON array in LLM response");
    }
    return JSON.parse(match[0]);
  }
}

function splitScriptIntoSentences(script) {
  return String(script || "")
    .replace(/\s+/g, "")
    .match(/[^。！？!?；;]+[。！？!?；;]?/g)
    ?.map((item) => item.trim())
    .filter(Boolean)
    .map((item) => (/[。！？!?；;]$/.test(item) ? item : `${item}。`)) || [];
}

async function generateScript(body) {
  const { settings, brief } = body;
  const durationText = String(brief.duration || "30 秒");
  const durationSeconds = Number(durationText.match(/\d+/)?.[0] || 30);
  const targetChars = Math.max(120, Math.round(durationSeconds * 5.5));
  const minChars = Math.max(90, Math.round(targetChars * 0.75));
  const sentenceCount = Math.max(5, Math.round(durationSeconds / 5));
  const prompt = `
请为一个短视频生成口播文案。

要求：
1. 只输出可直接朗读的正文，不要标题，不要 Markdown，不要分镜编号。
2. 开头要有明确钩子，但不要说“欢迎来到本视频”。
3. 必须是一整段完整口播稿，不是标语，不是摘要，不是单句。
4. 至少 ${sentenceCount} 句，约 ${targetChars} 个汉字，最低不少于 ${minChars} 个汉字。
5. 语言使用中文，句子之间自然衔接，适合后续拆成 4 到 8 个分镜。
6. 时长目标：${brief.duration}
7. 平台：${brief.platform}
8. 内容风格：${brief.style}
9. 主题：${brief.topic}
`.trim();

  let content = await callOpenAiCompatible(
    settings,
    [
      {
        role: "system",
        content:
          "你是短视频文案策划，擅长为社交平台生成完整、有节奏、适合配音的中文口播稿。输出必须是正文，不要解释创作思路。",
      },
      { role: "user", content: prompt },
    ],
    { maxTokens: 2500 }
  );

  const compactLength = content.replace(/\s/g, "").length;
  const sentenceLikeCount = (content.match(/[。！？!?]/g) || []).length;
  if (compactLength < minChars || sentenceLikeCount < Math.min(4, sentenceCount)) {
    content = await callOpenAiCompatible(
      settings,
      [
        {
          role: "system",
          content:
            "你是短视频文案策划。请直接输出一整段可朗读的中文口播正文，不要解释，不要标题。",
        },
        {
          role: "user",
          content: `${prompt}\n\n上一次输出太短。请扩写成完整口播稿，必须超过 ${minChars} 个汉字，包含清晰开场、展开、转折和结尾。`,
        },
      ],
      { temperature: 0.8, maxTokens: 3000 }
    );
  }

  return { script: content };
}

async function generateStoryboard(body) {
  const { settings, script } = body;
  const prompt = `
请把下面短视频口播文案拆成分镜单句 JSON。

输出要求：
只输出 JSON 数组，不要 Markdown。数组每一项字段如下：
- voiceText: 当前镜头旁白。每个分镜尽量只保留一句完整口播，不要把多句话塞进同一个分镜。
- subtitleText: 简短字幕，不超过 18 个汉字。

不要输出 visual、keywords、duration。后续会根据每句真实音频时长再生成画面和素材搜索词。

文案：
${script}
`.trim();

  const content = await callOpenAiCompatible(
    settings,
    [
      {
        role: "system",
        content: "你是短视频分镜导演。你只输出结构化 JSON，便于程序解析。",
      },
      { role: "user", content: prompt },
    ],
    { temperature: 0.4, maxTokens: 3500 }
  );

  let scenes = extractJsonArray(content).map((scene, index) => ({
    id: index + 1,
    voiceText: String(scene.voiceText || "").trim(),
    subtitleText: String(scene.subtitleText || "").trim(),
    visual: "",
    keywords: "",
    duration: 0,
    asset: "待匹配",
    locked: false,
  }));
  scenes = scenes.filter((scene) => scene.voiceText);
  if (!scenes.length) {
    scenes = splitScriptIntoSentences(script).map((sentence, index) => ({
      id: index + 1,
      voiceText: sentence,
      subtitleText: sentence.replace(/[。！？!?；;]/g, "").slice(0, 18),
      visual: "",
      keywords: "",
      duration: 0,
      asset: "待匹配",
      locked: false,
    }));
  }

  return { scenes };
}

async function enrichStoryboard(body) {
  const { settings, scenes } = body;
  const prompt = `
请为下面分镜生成画面描述和英文素材搜索词。

输出要求：
只输出 JSON 数组，不要 Markdown。数组长度和输入分镜一致，每一项字段如下：
- visual: 中文画面描述，具体到人物/场景/动作/氛围
- keywords: 1 到 4 个英文素材搜索词，适合 Pexels 或 Pixabay 搜索

分镜：
${JSON.stringify(
  (scenes || []).map((scene) => ({
    id: scene.id,
    voiceText: scene.voiceText,
    duration: scene.duration,
  })),
  null,
  2
)}
`.trim();

  const content = await callOpenAiCompatible(
    settings,
    [
      {
        role: "system",
        content: "你是短视频素材导演。你只输出结构化 JSON，便于程序解析。",
      },
      { role: "user", content: prompt },
    ],
    { temperature: 0.5, maxTokens: 3500 }
  );

  const enriched = extractJsonArray(content);
  return {
    scenes: (scenes || []).map((scene, index) => ({
      ...scene,
      visual: String(enriched[index]?.visual || scene.visual || "").trim(),
      keywords: String(enriched[index]?.keywords || scene.keywords || "").trim(),
    })),
  };
}

async function searchMaterials(body) {
  const { settings, query, source } = body;
  const materialSource = source || settings.materialSource || "Pexels + 本地素材";
  const usePixabay = materialSource.includes("Pixabay");
  const key = usePixabay ? settings.pixabayKey : settings.pexelsKey;
  if (!key) {
    throw new Error(`${usePixabay ? "Pixabay" : "Pexels"} API Key is required`);
  }

  if (usePixabay) {
    const url = new URL("https://pixabay.com/api/videos/");
    url.searchParams.set("key", key);
    url.searchParams.set("q", query);
    url.searchParams.set("per_page", "6");
    const response = await fetch(url);
    const data = await response.json();
    if (!response.ok) {
      throw new Error(`Pixabay search failed: ${JSON.stringify(data).slice(0, 300)}`);
    }
    return {
      materials: (data.hits || []).map((item) => ({
        id: String(item.id),
        title: item.tags,
        thumbnail: item.picture_id
          ? `https://i.vimeocdn.com/video/${item.picture_id}_295x166.jpg`
          : "",
        url: item.videos?.medium?.url || item.videos?.large?.url || item.videos?.small?.url,
        source: "Pixabay",
        duration: item.duration,
      })),
    };
  }

  const url = new URL("https://api.pexels.com/videos/search");
  url.searchParams.set("query", query);
  url.searchParams.set("per_page", "6");
  url.searchParams.set("orientation", "portrait");
  const response = await fetch(url, {
    headers: { Authorization: key },
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(`Pexels search failed: ${JSON.stringify(data).slice(0, 300)}`);
  }
  return {
    materials: (data.videos || []).map((item) => ({
      id: String(item.id),
      title: item.user?.name || "Pexels video",
      thumbnail: item.image,
      url:
        item.video_files?.find((file) => file.quality === "hd")?.link ||
        item.video_files?.[0]?.link,
      source: "Pexels",
      duration: item.duration,
    })),
  };
}

async function downloadMaterial(body) {
  const { projectId, sceneId, materialUrl, title } = body;
  if (!materialUrl) {
    throw new Error("materialUrl is required");
  }
  const { id, dir } = await ensureProject(projectId);
  const response = await fetch(materialUrl);
  if (!response.ok) {
    throw new Error(`素材下载失败 ${response.status}`);
  }

  const contentType = response.headers.get("content-type") || "";
  const urlPath = new URL(materialUrl).pathname;
  let ext = path.extname(urlPath).split("?")[0] || ".mp4";
  if (contentType.includes("jpeg")) ext = ".jpg";
  if (contentType.includes("png")) ext = ".png";
  if (contentType.includes("mp4")) ext = ".mp4";

  const filename = `scene-${safeSegment(sceneId || "1")}${ext}`;
  const relative = `assets/${filename}`;
  const file = path.join(dir, relative);
  const bytes = Buffer.from(await response.arrayBuffer());
  await writeFile(file, bytes);
  await saveProjectSnapshot(id, {
    lastDownloadedMaterial: {
      sceneId,
      title,
      sourceUrl: materialUrl,
      file: relative,
      downloadedAt: new Date().toISOString(),
    },
  });

  return {
    projectId: id,
    file: relative,
    assetUrl: publicProjectUrl(id, relative),
  };
}

async function synthesizeMimoAudio({ settings, text, instruction, voice }) {
  const apiKey = settings.mimoApiKey || process.env.MIMO_API_KEY;
  if (!apiKey) {
    throw new Error("MiMo API Key is required");
  }

  const payload = {
    model: settings.mimoTtsModel || "mimo-v2.5-tts",
    messages: [
      {
        role: "user",
        content:
          instruction ||
          "用自然、清晰、适合短视频口播的语气朗读。节奏轻快但不要夸张，重点词稍作强调。",
      },
      {
        role: "assistant",
        content: String(text || "").trim(),
      },
    ],
    audio: {
      format: "wav",
      voice: voice || settings.mimoVoice || "冰糖",
    },
  };

  if (!payload.messages[1].content) {
    throw new Error("Voice text is required");
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 180_000);
  let response;
  try {
    response = await fetch("https://api.xiaomimimo.com/v1/chat/completions", {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        "api-key": apiKey,
      },
      body: JSON.stringify(payload),
    });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error("MiMo TTS 响应超时，请稍后重试或缩短文本。");
    }
    throw new Error(
      `无法连接 MiMo TTS 服务。原始错误：${
        error instanceof Error ? error.message : String(error)
      }`
    );
  } finally {
    clearTimeout(timeout);
  }

  const raw = await response.text();
  if (!response.ok) {
    throw new Error(`MiMo TTS request failed ${response.status}: ${raw.slice(0, 500)}`);
  }

  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new Error(`MiMo TTS returned non-JSON response: ${raw.slice(0, 300)}`);
  }

  const audioBase64 = data?.choices?.[0]?.message?.audio?.data;
  if (!audioBase64) {
    throw new Error("MiMo TTS 返回为空，没有找到 audio.data");
  }
  return {
    audioBase64,
    audioBuffer: Buffer.from(audioBase64, "base64"),
    model: payload.model,
    voice: payload.audio.voice,
    instruction: payload.messages[0].content,
  };
}

async function probeDuration(file, settings) {
  const ffprobe = resolveFfprobe(settings);
  const { stdout } = await execFileAsync(
    ffprobe,
    [
      "-v",
      "error",
      "-show_entries",
      "format=duration",
      "-of",
      "default=noprint_wrappers=1:nokey=1",
      file,
    ],
    { timeout: 30_000 }
  );
  const duration = Number.parseFloat(String(stdout).trim());
  if (!Number.isFinite(duration) || duration <= 0) {
    throw new Error(`无法读取音频时长：${path.basename(file)}`);
  }
  return Number(duration.toFixed(3));
}

async function concatSceneAudio({ id, dir, scenes, settings }) {
  const ffmpeg = resolveFfmpeg(settings);
  const listFile = path.join(dir, "voice-list.txt");
  const listContent = scenes
    .map((scene) => `file '${String(scene.audioFile).replaceAll("\\", "/")}'`)
    .join("\n");
  await writeFile(listFile, listContent, "utf-8");
  const output = path.join(dir, "voice.wav");
  await execFileAsync(
    ffmpeg,
    ["-y", "-f", "concat", "-safe", "0", "-i", listFile, "-c", "copy", output],
    { timeout: 10 * 60_000 }
  );
  return {
    file: "voice.wav",
    audioUrl: publicProjectUrl(id, "voice.wav"),
    duration: await probeDuration(output, settings),
  };
}

async function generateVoice(body) {
  const { projectId, settings, text, instruction, voice } = body;
  const audio = await synthesizeMimoAudio({ settings, text, instruction, voice });
  const { id, dir } = await ensureProject(projectId);
  const voiceFile = "voice.wav";
  const voicePath = path.join(dir, voiceFile);
  await writeFile(voicePath, audio.audioBuffer);
  const duration = await probeDuration(voicePath, settings);
  await saveProjectSnapshot(id, {
    voice: {
      file: voiceFile,
      duration,
      model: audio.model,
      voice: audio.voice,
      instruction: audio.instruction,
      generatedAt: new Date().toISOString(),
    },
  });

  return {
    projectId: id,
    mimeType: "audio/wav",
    duration,
    audioDataUrl: `data:audio/wav;base64,${audio.audioBase64}`,
    audioUrl: publicProjectUrl(id, voiceFile),
  };
}

async function generateSceneVoices(body) {
  const { projectId, settings, scenes, instruction, voice } = body;
  const { id, dir } = await ensureProject(projectId);
  await mkdir(path.join(dir, "voice"), { recursive: true });
  const nextScenes = [];

  for (const scene of scenes || []) {
    const text = String(scene.voiceText || "").trim();
    if (!text) {
      throw new Error(`第 ${scene.id} 个分镜没有旁白文本。`);
    }
    const audio = await synthesizeMimoAudio({ settings, text, instruction, voice });
    const relative = `voice/scene-${safeSegment(scene.id)}.wav`;
    const file = path.join(dir, relative);
    await writeFile(file, audio.audioBuffer);
    const sceneDuration = await probeDuration(file, settings);
    nextScenes.push({
      ...scene,
      duration: sceneDuration,
      audioFile: relative,
      audioUrl: publicProjectUrl(id, relative),
    });
  }

  const combined = await concatSceneAudio({ id, dir, scenes: nextScenes, settings });
  await saveProjectSnapshot(id, {
    scenes: nextScenes,
    voice: {
      file: combined.file,
      duration: combined.duration,
      model: settings.mimoTtsModel || "mimo-v2.5-tts",
      voice: voice || settings.mimoVoice || "冰糖",
      instruction:
        instruction ||
        "用自然、清晰、适合短视频口播的语气朗读。节奏轻快但不要夸张，重点词稍作强调。",
      generatedAt: new Date().toISOString(),
    },
  });

  return {
    projectId: id,
    scenes: nextScenes,
    audioUrl: combined.audioUrl,
    duration: combined.duration,
  };
}

function formatSrtTime(seconds) {
  const ms = Math.max(0, Math.round(seconds * 1000));
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  const milli = ms % 1000;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")},${String(milli).padStart(3, "0")}`;
}

function splitSubtitleText(text, maxChars = 12) {
  const normalized = String(text || "")
    .replace(/\s+/g, "")
    .replace(/[，。！？、；：,.!?;:]/g, "")
    .trim();
  if (!normalized) {
    return [];
  }
  const chunks = [];
  let buffer = "";
  for (const part of normalized.split(/([，。！？、；：,.!?;:])/)) {
    if (!part) continue;
    if (/^[，。！？、；：,.!?;:]$/.test(part) && buffer) {
      buffer = `${buffer}${part}`;
      continue;
    }
    const candidate = `${buffer}${part}`;
    if (candidate.length <= maxChars) {
      buffer = candidate;
      continue;
    }
    if (buffer) {
      chunks.push(buffer);
      buffer = part;
    } else {
      chunks.push(part);
      buffer = "";
    }
  }
  if (buffer) chunks.push(buffer);

  const finalChunks = [];
  for (let chunk of chunks) {
    while (chunk.length > maxChars) {
      finalChunks.push(chunk.slice(0, maxChars));
      chunk = chunk.slice(maxChars);
    }
    if (chunk) finalChunks.push(chunk);
  }
  return finalChunks.reduce((merged, chunk) => {
    if (/^[，。！？、；：,.!?;:]+$/.test(chunk) && merged.length) {
      merged[merged.length - 1] = `${merged[merged.length - 1]}${chunk}`;
    } else {
      merged.push(chunk);
    }
    return merged;
  }, []);
}

function wrapSubtitleText(text, maxLineChars = 12, maxLines = 1) {
  return text;
}

async function generateWhisperSubtitles({ id, dir, settings }) {
  const audioPath = path.join(dir, "voice.wav");
  if (!existsSync(audioPath)) {
    throw new Error("还没有生成 voice.wav，请先到配音页按分镜生成 MiMo 配音。");
  }
  const modelPath = settings?.whisperModelPath || localWhisperModelPath;
  if (!existsSync(modelPath)) {
    throw new Error(`没有找到 faster-whisper 模型目录：${modelPath}`);
  }

  const scriptPath = path.join(__dirname, "transcribe_srt.py");
  const outputPath = path.join(dir, "subtitles.srt");
  const python =
    settings?.pythonPath ||
    (existsSync(localWhisperPythonPath) ? localWhisperPythonPath : process.env.PYTHON || "python");
  await execFileAsync(
    python,
    [
      scriptPath,
      "--model",
      modelPath,
      "--audio",
      audioPath,
      "--output",
      outputPath,
      "--language",
      settings?.whisperLanguage || "zh",
      "--device",
      settings?.whisperDevice || "auto",
      "--compute-type",
      settings?.whisperComputeType || "int8",
      "--max-chars",
      String(settings?.subtitleMaxChars || 12),
      "--max-line-chars",
      String(settings?.subtitleMaxLineChars || settings?.subtitleMaxChars || 12),
      "--max-lines",
      String(settings?.subtitleMaxLines || 1),
    ],
    {
      cwd: rootDir,
      timeout: 30 * 60_000,
      env: {
        ...process.env,
        KMP_DUPLICATE_LIB_OK: "TRUE",
        OMP_NUM_THREADS: process.env.OMP_NUM_THREADS || "4",
      },
    }
  );
  return outputPath;
}

async function generateSubtitles(body) {
  const { projectId, scenes, settings } = body;
  const { id, dir } = await ensureProject(projectId);
  let source = "scene-timeline";

  if (existsSync(path.join(dir, "voice.wav"))) {
    try {
      await generateWhisperSubtitles({ id, dir, settings });
      source = "faster-whisper-large-v3";
      await saveProjectSnapshot(id, {
        subtitles: {
          file: "subtitles.srt",
          source,
          modelPath: settings?.whisperModelPath || localWhisperModelPath,
          generatedAt: new Date().toISOString(),
        },
      });
      return {
        projectId: id,
        subtitleUrl: publicProjectUrl(id, "subtitles.srt"),
        source,
      };
    } catch (error) {
      if (!scenes?.length) {
        throw error;
      }
      source = `scene-timeline-fallback: ${
        error instanceof Error ? error.message : String(error)
      }`;
    }
  }

  let cursor = 0;
  let subtitleIndex = 1;
  const maxChars = Number(settings?.subtitleMaxChars || 12);
  const maxLineChars = Number(settings?.subtitleMaxLineChars || maxChars);
  const maxLines = Number(settings?.subtitleMaxLines || 1);
  const content = (scenes || [])
    .flatMap((scene) => {
      const duration = Number(scene.duration || 4);
      const start = cursor;
      const end = cursor + duration;
      cursor = end;
      const chunks = splitSubtitleText(scene.subtitleText || scene.voiceText || "", maxChars);
      const totalChars = chunks.reduce((sum, chunk) => sum + Math.max(1, chunk.length), 0);
      let chunkCursor = start;
      return chunks.map((chunk, chunkIndex) => {
        const chunkEnd =
          chunkIndex === chunks.length - 1
            ? end
            : Math.min(
                end,
                chunkCursor + (duration * Math.max(1, chunk.length)) / Math.max(1, totalChars)
              );
        const cue = `${subtitleIndex++}\n${formatSrtTime(chunkCursor)} --> ${formatSrtTime(
          chunkEnd
        )}\n${wrapSubtitleText(chunk, maxLineChars, maxLines)}\n`;
        chunkCursor = chunkEnd;
        return cue;
      });
    })
    .join("\n");
  await writeFile(path.join(dir, "subtitles.srt"), content, "utf-8");
  await saveProjectSnapshot(id, {
    subtitles: {
      file: "subtitles.srt",
      source,
      generatedAt: new Date().toISOString(),
    },
  });
  return {
    projectId: id,
    subtitleUrl: publicProjectUrl(id, "subtitles.srt"),
    source,
  };
}

async function saveProject(body) {
  const { projectId, project } = body;
  return saveProjectSnapshot(projectId, project || {});
}

async function renderVideo(body) {
  const { projectId, scenes, settings } = body;
  const { id, dir } = await ensureProject(projectId);
  const ffmpeg = resolveFfmpeg(settings);
  const voicePath = path.join(dir, "voice.wav");
  if (!existsSync(voicePath)) {
    throw new Error("还没有生成 voice.wav，请先到配音页按分镜生成 MiMo 配音。");
  }

  const renderScenes = scenes || [];
  if (!renderScenes.length) {
    throw new Error("没有可渲染的分镜。请先按分镜合成音频，让系统获取真实时长。");
  }
  const missingDuration = renderScenes.find((scene) => !Number(scene.duration || 0));
  if (missingDuration) {
    throw new Error(`第 ${missingDuration.id} 个分镜还没有真实音频时长，请先重新生成分镜配音。`);
  }

  const missingAsset = renderScenes.find((scene) => !scene.localAssetFile);
  if (missingAsset) {
    throw new Error(`第 ${missingAsset.id} 个分镜还没有下载素材，请先到素材页下载。`);
  }

  const assetPaths = renderScenes.map((scene) => path.join(dir, scene.localAssetFile));
  const missingAssetPath = assetPaths.find((assetPath) => !existsSync(assetPath));
  if (missingAssetPath) {
    throw new Error(`素材文件不存在：${path.relative(dir, missingAssetPath)}`);
  }

  try {
    await execFileAsync(ffmpeg, ["-version"], { timeout: 10_000 });
  } catch {
    throw new Error(
      "没有找到 ffmpeg。请安装 ffmpeg 并加入 PATH，或在设置中配置 ffmpegPath 后再渲染。"
    );
  }

  await generateSubtitles({ projectId: id, scenes: renderScenes });

  const audioDuration = await probeDuration(voicePath, settings);
  const sceneDurationTotal = renderScenes.reduce(
    (sum, scene) => sum + Number(scene.duration || 0),
    0
  );
  const output = path.join(dir, "final.mp4");
  const args = ["-y"];
  const imageExts = new Set([".jpg", ".jpeg", ".png", ".webp"]);
  renderScenes.forEach((scene, index) => {
    const assetPath = assetPaths[index];
    const duration = String(Math.max(0.2, Number(scene.duration || 4)));
    if (imageExts.has(path.extname(assetPath).toLowerCase())) {
      args.push("-loop", "1", "-t", duration, "-i", assetPath);
    } else {
      args.push("-stream_loop", "-1", "-t", duration, "-i", assetPath);
    }
  });
  args.push("-i", voicePath);

  const videoFilters = renderScenes
    .map(
      (_, index) =>
        `[${index}:v]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1,format=yuv420p[v${index}]`
    )
    .join(";");
  const concatInputs = renderScenes.map((_, index) => `[v${index}]`).join("");
  const subtitlePath = path.join(dir, "subtitles.srt");
  const subtitleFilter = existsSync(subtitlePath)
    ? ";[vcat]subtitles=subtitles.srt[vout]"
    : "";
  const filterComplex = `${videoFilters};${concatInputs}concat=n=${renderScenes.length}:v=1:a=0[vcat]${subtitleFilter}`;
  const mappedVideo = existsSync(subtitlePath) ? "[vout]" : "[vcat]";
  args.push(
    "-filter_complex",
    filterComplex,
    "-map",
    mappedVideo,
    "-map",
    `${renderScenes.length}:a:0`,
    "-t",
    String(Math.max(audioDuration, 1)),
    "-c:v",
    "libx264",
    "-c:a",
    "aac",
    "-pix_fmt",
    "yuv420p",
    "-shortest",
    output
  );

  await execFileAsync(
    ffmpeg,
    args,
    { cwd: dir, timeout: 10 * 60_000 }
  );
  await saveProjectSnapshot(id, {
    render: {
      file: "final.mp4",
      sceneCount: renderScenes.length,
      audioDuration,
      sceneDurationTotal,
      subtitlesBurned: existsSync(subtitlePath),
      generatedAt: new Date().toISOString(),
    },
  });
  return {
    projectId: id,
    videoUrl: publicProjectUrl(id, "final.mp4"),
  };
}

async function handleApi(req, res) {
  try {
    if (req.method === "OPTIONS") {
      sendJson(res, 200, { ok: true });
      return;
    }

    const body = await readJson(req);
    if (req.url === "/api/generate-script" && req.method === "POST") {
      sendJson(res, 200, await generateScript(body));
      return;
    }
    if (req.url === "/api/save-project" && req.method === "POST") {
      sendJson(res, 200, await saveProject(body));
      return;
    }
    if (req.url === "/api/generate-storyboard" && req.method === "POST") {
      sendJson(res, 200, await generateStoryboard(body));
      return;
    }
    if (req.url === "/api/enrich-storyboard" && req.method === "POST") {
      sendJson(res, 200, await enrichStoryboard(body));
      return;
    }
    if (req.url === "/api/search-materials" && req.method === "POST") {
      sendJson(res, 200, await searchMaterials(body));
      return;
    }
    if (req.url === "/api/download-material" && req.method === "POST") {
      sendJson(res, 200, await downloadMaterial(body));
      return;
    }
    if (req.url === "/api/generate-voice" && req.method === "POST") {
      sendJson(res, 200, await generateVoice(body));
      return;
    }
    if (req.url === "/api/generate-scene-voices" && req.method === "POST") {
      sendJson(res, 200, await generateSceneVoices(body));
      return;
    }
    if (req.url === "/api/generate-subtitles" && req.method === "POST") {
      sendJson(res, 200, await generateSubtitles(body));
      return;
    }
    if (req.url === "/api/render-video" && req.method === "POST") {
      sendJson(res, 200, await renderVideo(body));
      return;
    }

    sendJson(res, 404, { error: "API route not found" });
  } catch (error) {
    sendJson(res, 500, { error: error instanceof Error ? error.message : String(error) });
  }
}

async function serveStatic(req, res) {
  const requestPath = decodeURIComponent(new URL(req.url || "/", "http://localhost").pathname);
  if (requestPath.startsWith("/projects/")) {
    const relative = requestPath.replace(/^\/projects\//, "");
    const filePath = path.normalize(path.join(storageDir, relative));
    if (!filePath.startsWith(storageDir)) {
      res.writeHead(403);
      res.end("Forbidden");
      return;
    }
    try {
      const content = await readFile(filePath);
      res.writeHead(200, {
        "Content-Type": mimeTypes[path.extname(filePath)] || "application/octet-stream",
      });
      res.end(content);
    } catch {
      res.writeHead(404);
      res.end("Project file not found");
    }
    return;
  }

  const safePath = requestPath === "/" ? "/index.html" : requestPath;
  const filePath = path.normalize(path.join(distDir, safePath));

  if (!filePath.startsWith(distDir)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }

  const targetPath = existsSync(filePath) ? filePath : path.join(distDir, "index.html");
  try {
    const content = await readFile(targetPath);
    res.writeHead(200, {
      "Content-Type": mimeTypes[path.extname(targetPath)] || "application/octet-stream",
    });
    res.end(content);
  } catch {
    res.writeHead(404);
    res.end("Not found. Run npm run build first.");
  }
}

createServer((req, res) => {
  if (req.url?.startsWith("/api/")) {
    void handleApi(req, res);
    return;
  }
  void serveStatic(req, res);
}).listen(port, "127.0.0.1", () => {
  console.log(`AI Video Workbench running at http://127.0.0.1:${port}`);
});
