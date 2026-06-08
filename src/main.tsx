import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Clapperboard,
  Download,
  Film,
  FileText,
  FolderOpen,
  Image,
  LayoutDashboard,
  Mic2,
  Music2,
  Play,
  Plus,
  RefreshCw,
  Scissors,
  Settings,
  Sparkles,
  Subtitles,
  Trash2,
} from "lucide-react";
import "./styles.css";

type StepId =
  | "brief"
  | "script"
  | "storyboard"
  | "voice"
  | "assets"
  | "subtitles"
  | "music"
  | "preview"
  | "export";

type Scene = {
  id: number;
  voiceText: string;
  subtitleText: string;
  visual: string;
  keywords: string;
  duration: number;
  asset: string;
  assetUrl?: string;
  localAssetUrl?: string;
  localAssetFile?: string;
  audioUrl?: string;
  audioFile?: string;
  locked: boolean;
};

type AppSettings = {
  llmProvider: string;
  baseUrl: string;
  modelName: string;
  apiKey: string;
  materialSource: string;
  pexelsKey: string;
  pixabayKey: string;
  ttsProvider: string;
  mimoApiKey: string;
  mimoTtsModel: string;
  mimoVoice: string;
  mimoVoiceInstruction: string;
  ffmpegPath: string;
  outputPath: string;
};

type ProjectState = {
  activeStep: StepId;
  topic: string;
  platform: string;
  style: string;
  duration: string;
  script: string;
  scenes: Scene[];
  voice: string;
  subtitleStyle: string;
  music: string;
  backendProjectId: string;
  voiceAudioUrl: string;
  subtitleUrl: string;
  finalVideoUrl: string;
};

type LocalProject = {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  state: ProjectState;
};

const defaultSettings: AppSettings = {
  llmProvider: "OpenAI Compatible",
  baseUrl: "http://127.0.0.1:1234/v1",
  modelName: "qwen2.5:7b",
  apiKey: "",
  materialSource: "Pexels + 本地素材",
  pexelsKey: "",
  pixabayKey: "",
  ttsProvider: "Xiaomi MiMo TTS",
  mimoApiKey: "",
  mimoTtsModel: "mimo-v2.5-tts",
  mimoVoice: "冰糖",
  mimoVoiceInstruction: "用自然、清晰、适合短视频口播的语气朗读。节奏轻快但不要夸张，重点词稍作强调。",
  ffmpegPath: "",
  outputPath: "./outputs",
};

const apiBase =
  typeof window !== "undefined" && window.location.port === "5180"
    ? ""
    : "http://127.0.0.1:5180";

function loadSettings(): AppSettings {
  try {
    const stored = localStorage.getItem("ai-video-workbench-settings");
    if (!stored) {
      return defaultSettings;
    }
    const parsed = { ...defaultSettings, ...JSON.parse(stored) };
    if (
      parsed.modelName === "qwen3.5-27b-claude-4.6-opus-reasoning-distilled-v2" ||
      parsed.modelName === "qwen/qwen3.5-9b"
    ) {
      return defaultSettings;
    }
    return parsed;
  } catch {
    return defaultSettings;
  }
}

async function postApi<T>(path: string, payload: unknown): Promise<T> {
  const response = await fetch(`${apiBase}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data?.error || "Request failed");
  }
  return data as T;
}

const steps: Array<{ id: StepId; label: string; short: string; icon: React.ElementType }> = [
  { id: "brief", label: "选题", short: "目标", icon: LayoutDashboard },
  { id: "script", label: "文案", short: "内容", icon: FileText },
  { id: "storyboard", label: "分镜", short: "单句", icon: Scissors },
  { id: "voice", label: "配音", short: "定时", icon: Mic2 },
  { id: "assets", label: "素材", short: "画面", icon: Image },
  { id: "subtitles", label: "字幕", short: "文字", icon: Subtitles },
  { id: "music", label: "音乐", short: "氛围", icon: Music2 },
  { id: "preview", label: "预览", short: "检查", icon: Play },
  { id: "export", label: "导出", short: "成片", icon: Download },
];

const initialScenes: Scene[] = [
  {
    id: 1,
    voiceText: "很多人以为高效生活等于把每一分钟都塞满。",
    subtitleText: "高效不等于塞满时间",
    visual: "清晨桌面、待办清单、手机提醒不断弹出",
    keywords: "morning desk productivity",
    duration: 5,
    asset: "在线素材 A",
    locked: false,
  },
  {
    id: 2,
    voiceText: "真正拉开差距的，是知道哪些事情今天根本不该做。",
    subtitleText: "真正重要的是取舍",
    visual: "用户划掉无意义任务，只保留三件关键事项",
    keywords: "planning focus checklist",
    duration: 6,
    asset: "本地素材 03",
    locked: true,
  },
  {
    id: 3,
    voiceText: "先保护注意力，再安排任务，效率才会自然出现。",
    subtitleText: "先保护注意力",
    visual: "安静工作区、番茄钟、专注写作",
    keywords: "deep work timer",
    duration: 6,
    asset: "在线素材 B",
    locked: false,
  },
];

const projectDbName = "ai-video-workbench-db";
const projectStoreName = "projects";

function createProjectState(): ProjectState {
  return {
    activeStep: "brief",
    topic: "",
    platform: "抖音",
    style: "干货",
    duration: "30 秒",
    script: "",
    scenes: [],
    voice: "温和女声",
    subtitleStyle: "白字黑描边",
    music: "轻快电子",
    backendProjectId: "",
    voiceAudioUrl: "",
    subtitleUrl: "",
    finalVideoUrl: "",
  };
}

function openProjectDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(projectDbName, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(projectStoreName)) {
        db.createObjectStore(projectStoreName, { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function readLocalProjects(): Promise<LocalProject[]> {
  const db = await openProjectDb();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(projectStoreName, "readonly");
    const request = transaction.objectStore(projectStoreName).getAll();
    request.onsuccess = () => {
      resolve(
        (request.result as LocalProject[]).sort(
          (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
        )
      );
    };
    request.onerror = () => reject(request.error);
    transaction.oncomplete = () => db.close();
  });
}

async function writeLocalProject(project: LocalProject): Promise<void> {
  const db = await openProjectDb();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(projectStoreName, "readwrite");
    transaction.objectStore(projectStoreName).put(project);
    transaction.oncomplete = () => {
      db.close();
      resolve();
    };
    transaction.onerror = () => reject(transaction.error);
  });
}

async function removeLocalProject(projectId: string): Promise<void> {
  const db = await openProjectDb();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(projectStoreName, "readwrite");
    transaction.objectStore(projectStoreName).delete(projectId);
    transaction.oncomplete = () => {
      db.close();
      resolve();
    };
    transaction.onerror = () => reject(transaction.error);
  });
}

function App() {
  const initialProjectState = createProjectState();
  const [localProjects, setLocalProjects] = useState<LocalProject[]>([]);
  const [activeLocalProjectId, setActiveLocalProjectId] = useState("");
  const [projectName, setProjectName] = useState("");
  const [projectManagerMessage, setProjectManagerMessage] = useState("");
  const [projectStoreReady, setProjectStoreReady] = useState(false);
  const [activeStep, setActiveStep] = useState<StepId>(initialProjectState.activeStep);
  const [topic, setTopic] = useState(initialProjectState.topic);
  const [platform, setPlatform] = useState(initialProjectState.platform);
  const [style, setStyle] = useState(initialProjectState.style);
  const [duration, setDuration] = useState(initialProjectState.duration);
  const [script, setScript] = useState(initialProjectState.script);
  const [scenes, setScenes] = useState<Scene[]>(initialProjectState.scenes);
  const [voice, setVoice] = useState(initialProjectState.voice);
  const [subtitleStyle, setSubtitleStyle] = useState(initialProjectState.subtitleStyle);
  const [music, setMusic] = useState(initialProjectState.music);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [busyAction, setBusyAction] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const [voiceAudioUrl, setVoiceAudioUrl] = useState(initialProjectState.voiceAudioUrl);
  const [projectId, setProjectId] = useState(initialProjectState.backendProjectId);
  const [subtitleUrl, setSubtitleUrl] = useState(initialProjectState.subtitleUrl);
  const [finalVideoUrl, setFinalVideoUrl] = useState(initialProjectState.finalVideoUrl);

  useEffect(() => {
    localStorage.setItem("ai-video-workbench-settings", JSON.stringify(settings));
  }, [settings]);

  useEffect(() => {
    void refreshLocalProjects();
  }, []);

  const refreshLocalProjects = async () => {
    try {
      const projects = await readLocalProjects();
      setLocalProjects(projects);
    } catch (error) {
      setProjectManagerMessage(error instanceof Error ? error.message : String(error));
    }
  };

  const applyProjectState = (state: ProjectState) => {
    setActiveStep(state.activeStep);
    setTopic(state.topic);
    setPlatform(state.platform);
    setStyle(state.style);
    setDuration(state.duration);
    setScript(state.script);
    setScenes(state.scenes);
    setVoice(state.voice);
    setSubtitleStyle(state.subtitleStyle);
    setMusic(state.music);
    setProjectId(state.backendProjectId);
    setVoiceAudioUrl(state.voiceAudioUrl);
    setSubtitleUrl(state.subtitleUrl);
    setFinalVideoUrl(state.finalVideoUrl);
    setStatusMessage("");
  };

  const currentProjectState = (): ProjectState => ({
    activeStep,
    topic,
    platform,
    style,
    duration,
    script,
    scenes,
    voice,
    subtitleStyle,
    music,
    backendProjectId: projectId,
    voiceAudioUrl,
    subtitleUrl,
    finalVideoUrl,
  });

  useEffect(() => {
    if (!projectStoreReady || !activeLocalProjectId) {
      return;
    }
    const timeout = window.setTimeout(() => {
      const now = new Date().toISOString();
      const nextProject: LocalProject = {
        id: activeLocalProjectId,
        name: projectName || "未命名项目",
        createdAt: localProjects.find((project) => project.id === activeLocalProjectId)?.createdAt || now,
        updatedAt: now,
        state: currentProjectState(),
      };
      void writeLocalProject(nextProject).then(refreshLocalProjects).catch((error) => {
        setStatusMessage(error instanceof Error ? error.message : String(error));
      });
    }, 350);
    return () => window.clearTimeout(timeout);
  }, [
    activeStep,
    topic,
    platform,
    style,
    duration,
    script,
    scenes,
    voice,
    subtitleStyle,
    music,
    projectId,
    voiceAudioUrl,
    subtitleUrl,
    finalVideoUrl,
    projectName,
    activeLocalProjectId,
    projectStoreReady,
  ]);

  const createLocalProject = async () => {
    const now = new Date().toISOString();
    const state = createProjectState();
    const project: LocalProject = {
      id: crypto.randomUUID(),
      name: `短视频项目 ${new Date().toLocaleString("zh-CN", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })}`,
      createdAt: now,
      updatedAt: now,
      state,
    };
    try {
      await writeLocalProject(project);
      await refreshLocalProjects();
      applyProjectState(state);
      setProjectName(project.name);
      setActiveLocalProjectId(project.id);
      setProjectStoreReady(true);
      setProjectManagerMessage("");
    } catch (error) {
      setProjectManagerMessage(error instanceof Error ? error.message : String(error));
    }
  };

  const openLocalProject = (project: LocalProject) => {
    setProjectStoreReady(false);
    applyProjectState(project.state);
    setProjectName(project.name);
    setActiveLocalProjectId(project.id);
    setProjectManagerMessage("");
    window.setTimeout(() => setProjectStoreReady(true), 0);
  };

  const deleteLocalProject = async (projectIdToDelete: string) => {
    const projectToDelete = localProjects.find((project) => project.id === projectIdToDelete);
    if (!window.confirm(`确认删除「${projectToDelete?.name || "这个项目"}」吗？此操作会删除浏览器里的本地草稿。`)) {
      return;
    }
    try {
      await removeLocalProject(projectIdToDelete);
      if (activeLocalProjectId === projectIdToDelete) {
        setActiveLocalProjectId("");
        setProjectName("");
        setProjectStoreReady(false);
      }
      await refreshLocalProjects();
      setProjectManagerMessage("项目已删除。");
    } catch (error) {
      setProjectManagerMessage(error instanceof Error ? error.message : String(error));
    }
  };

  const backToProjectManager = async () => {
    setActiveLocalProjectId("");
    setProjectName("");
    setProjectStoreReady(false);
    await refreshLocalProjects();
  };

  const activeIndex = steps.findIndex((step) => step.id === activeStep);
  const totalDuration = useMemo(
    () => Math.round(scenes.reduce((sum, scene) => sum + Number(scene.duration || 0), 0) * 10) / 10,
    [scenes]
  );

  const go = (offset: number) => {
    if (offset === 1 && activeStep === "brief") {
      setActiveStep("script");
      void generateScriptWithAi();
      return;
    }
    const nextIndex = Math.min(Math.max(activeIndex + offset, 0), steps.length - 1);
    setActiveStep(steps[nextIndex].id);
  };

  const updateScene = <K extends keyof Scene>(id: number, key: K, value: Scene[K]) => {
    setScenes((current) =>
      current.map((scene) => (scene.id === id ? { ...scene, [key]: value } : scene))
    );
  };

  const projectPayload = () => ({
    topic,
    platform,
    style,
    duration,
    script,
    scenes,
    voice,
    subtitleStyle,
    music,
    settings: {
      ...settings,
      apiKey: settings.apiKey ? "***" : "",
      mimoApiKey: settings.mimoApiKey ? "***" : "",
    },
  });

  const saveProject = async () => {
    setBusyAction("save");
    setStatusMessage("");
    try {
      const result = await postApi<{ projectId: string; projectUrl: string }>("/api/save-project", {
        projectId,
        project: projectPayload(),
      });
      setProjectId(result.projectId);
      setStatusMessage(`项目已保存：${result.projectId}`);
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setBusyAction("");
    }
  };

  const splitStoryboardLocally = () => {
    const sentences = script
      .split(/[。！？!?]/)
      .map((item) => item.trim())
      .filter(Boolean);
    const nextScenes = sentences.map((sentence, index) => ({
      id: index + 1,
      voiceText: sentence + "。",
      subtitleText: sentence.length > 14 ? sentence.slice(0, 14) + "..." : sentence,
      visual: "",
      keywords: "",
      duration: 0,
      asset: "待匹配",
      locked: false,
    }));
    setScenes(nextScenes.length ? nextScenes : initialScenes);
  };

  const generateScriptWithAi = async () => {
    setBusyAction("script");
    setStatusMessage("");
    try {
      const result = await postApi<{ script: string }>("/api/generate-script", {
        settings,
        brief: { topic, platform, style, duration },
      });
      setScript(result.script);
      setStatusMessage("文案已由模型生成。");
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setBusyAction("");
    }
  };

  const generateStoryboardWithAi = async () => {
    setBusyAction("storyboard");
    setStatusMessage("");
    try {
      const result = await postApi<{ scenes: Scene[] }>("/api/generate-storyboard", {
        settings,
        script,
      });
      setScenes(result.scenes.length ? result.scenes : scenes);
      setStatusMessage("分镜已由模型生成。");
      setActiveStep("storyboard");
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setBusyAction("");
    }
  };

  const enrichStoryboardWithAi = async () => {
    setBusyAction("enrich");
    setStatusMessage("");
    try {
      const result = await postApi<{ scenes: Scene[] }>("/api/enrich-storyboard", {
        settings,
        scenes,
      });
      setScenes(result.scenes.length ? result.scenes : scenes);
      setStatusMessage("画面描述和素材搜索词已生成。");
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setBusyAction("");
    }
  };

  const searchMaterialForScene = async (scene: Scene) => {
    setBusyAction(`asset-${scene.id}`);
    setStatusMessage("");
    try {
      const result = await postApi<{
        materials: Array<{ title: string; url: string; source: string; duration: number }>;
      }>("/api/search-materials", {
        settings,
        query: scene.keywords || scene.visual || scene.voiceText,
      });
      const first = result.materials[0];
      if (!first) {
        setStatusMessage("没有找到可用素材，请换一个关键词。");
        return;
      }
      updateScene(scene.id, "asset", `${first.source}: ${first.title || first.url}`);
      updateScene(scene.id, "assetUrl", first.url);
      setStatusMessage(`已为第 ${scene.id} 个分镜匹配素材。`);
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setBusyAction("");
    }
  };

  const batchSearchMaterials = async () => {
    const searchableScenes = scenes.filter((scene) => !scene.locked);
    if (!searchableScenes.length) {
      setStatusMessage("没有可搜索的分镜，已锁定的分镜会被跳过。");
      return;
    }
    setBusyAction("batch-assets");
    setStatusMessage(`正在批量搜索 ${searchableScenes.length} 个分镜素材...`);
    const updates = new Map<number, Partial<Scene>>();
    let matchedCount = 0;
    try {
      for (const scene of searchableScenes) {
        const result = await postApi<{
          materials: Array<{ title: string; url: string; source: string; duration: number }>;
        }>("/api/search-materials", {
          settings,
          query: scene.keywords || scene.visual || scene.voiceText,
        });
        const first = result.materials[0];
        if (!first) {
          continue;
        }
        matchedCount += 1;
        updates.set(scene.id, {
          asset: `${first.source}: ${first.title || first.url}`,
          assetUrl: first.url,
        });
      }
      setScenes((current) =>
        current.map((scene) => (updates.has(scene.id) ? { ...scene, ...updates.get(scene.id) } : scene))
      );
      setStatusMessage(`批量搜索完成：${matchedCount} / ${searchableScenes.length} 个分镜已匹配素材。`);
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setBusyAction("");
    }
  };

  const downloadMaterialForScene = async (scene: Scene) => {
    if (!scene.assetUrl) {
      setStatusMessage("请先搜索素材，再下载。");
      return;
    }
    setBusyAction(`download-${scene.id}`);
    setStatusMessage("");
    try {
      const result = await postApi<{
        projectId: string;
        assetUrl: string;
        file: string;
      }>("/api/download-material", {
        projectId,
        sceneId: scene.id,
        materialUrl: scene.assetUrl,
        title: scene.asset,
      });
      setProjectId(result.projectId);
      setScenes((current) =>
        current.map((item) =>
          item.id === scene.id
            ? { ...item, localAssetUrl: result.assetUrl, localAssetFile: result.file }
            : item
        )
      );
      setStatusMessage(`第 ${scene.id} 个分镜素材已下载到项目目录。`);
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setBusyAction("");
    }
  };

  const batchDownloadMaterials = async () => {
    const downloadableScenes = scenes.filter((scene) => !scene.locked && scene.assetUrl && !scene.localAssetFile);
    if (!downloadableScenes.length) {
      setStatusMessage("没有可批量下载的素材，请先批量搜索素材，已锁定或已下载的分镜会被跳过。");
      return;
    }
    setBusyAction("batch-downloads");
    setStatusMessage(`正在批量下载 ${downloadableScenes.length} 个分镜素材...`);
    const updates = new Map<number, Partial<Scene>>();
    let nextProjectId = projectId;
    let downloadedCount = 0;
    try {
      for (const scene of downloadableScenes) {
        const result = await postApi<{
          projectId: string;
          assetUrl: string;
          file: string;
        }>("/api/download-material", {
          projectId: nextProjectId,
          sceneId: scene.id,
          materialUrl: scene.assetUrl,
          title: scene.asset,
        });
        nextProjectId = result.projectId;
        downloadedCount += 1;
        updates.set(scene.id, {
          localAssetUrl: result.assetUrl,
          localAssetFile: result.file,
        });
      }
      setProjectId(nextProjectId);
      setScenes((current) =>
        current.map((scene) => (updates.has(scene.id) ? { ...scene, ...updates.get(scene.id) } : scene))
      );
      setStatusMessage(`批量下载完成：${downloadedCount} / ${downloadableScenes.length} 个素材已下载到项目目录。`);
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setBusyAction("");
    }
  };

  const generateVoiceWithMimo = async () => {
    setBusyAction("voice");
    setStatusMessage("");
    setVoiceAudioUrl("");
    try {
      const result = await postApi<{
        projectId: string;
        scenes: Scene[];
        audioUrl: string;
        duration: number;
      }>(
        "/api/generate-scene-voices",
        {
          projectId,
          settings,
          scenes,
          instruction: settings.mimoVoiceInstruction,
          voice: settings.mimoVoice,
        }
      );
      setProjectId(result.projectId);
      setScenes(result.scenes);
      setVoiceAudioUrl(result.audioUrl);
      setStatusMessage(`MiMo 分镜配音已生成，总时长 ${result.duration.toFixed(1)} 秒。`);
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setBusyAction("");
    }
  };

  const generateSubtitlesFile = async () => {
    setBusyAction("subtitles");
    setStatusMessage("");
    try {
      const result = await postApi<{ projectId: string; subtitleUrl: string }>(
        "/api/generate-subtitles",
        { projectId, scenes, settings }
      );
      setProjectId(result.projectId);
      setSubtitleUrl(result.subtitleUrl);
      setStatusMessage("字幕文件 subtitles.srt 已生成。");
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setBusyAction("");
    }
  };

  const renderVideo = async () => {
    setBusyAction("render");
    setStatusMessage("");
    try {
      const result = await postApi<{ projectId: string; videoUrl: string }>("/api/render-video", {
        projectId,
        scenes,
        settings,
      });
      setProjectId(result.projectId);
      setFinalVideoUrl(result.videoUrl);
      setStatusMessage("视频已渲染完成。");
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setBusyAction("");
    }
  };

  if (!activeLocalProjectId) {
    return (
      <ProjectManager
        projects={localProjects}
        message={projectManagerMessage}
        createProject={createLocalProject}
        openProject={openLocalProject}
        deleteProject={deleteLocalProject}
      />
    );
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">
            <Clapperboard size={22} />
          </div>
          <div>
            <strong>Video Workbench</strong>
            <span>分镜式短视频生成</span>
          </div>
        </div>

        <div className="current-project">
          <span>当前项目</span>
          <input value={projectName} onChange={(event) => setProjectName(event.target.value)} />
          <button className="ghost-button" onClick={backToProjectManager}>
            <FolderOpen size={16} />
            项目库
          </button>
        </div>

        <nav className="step-nav" aria-label="创作流程">
          {steps.map((step, index) => {
            const Icon = step.icon;
            const isActive = step.id === activeStep;
            const isDone = index < activeIndex;
            return (
              <button
                className={`step-button ${isActive ? "active" : ""} ${isDone ? "done" : ""}`}
                key={step.id}
                onClick={() => setActiveStep(step.id)}
              >
                <span className="step-icon">
                  {isDone ? <Check size={16} /> : <Icon size={16} />}
                </span>
                <span>
                  <strong>{step.label}</strong>
                  <small>{step.short}</small>
                </span>
              </button>
            );
          })}
        </nav>

        <button className="settings-button" title="设置" onClick={() => setSettingsOpen(true)}>
          <Settings size={17} />
          模型与素材源设置
        </button>
      </aside>

      <main className="workspace">
        <header className="topbar">
          <div>
            <p className="eyebrow">第 {activeIndex + 1} 步 / {steps.length}</p>
            <h1>{steps[activeIndex].label}</h1>
          </div>
          <div className="top-actions">
            <button className="ghost-button" onClick={() => go(-1)} disabled={activeIndex === 0}>
              <ArrowLeft size={17} />
              上一步
            </button>
            <button className="primary-button" onClick={() => go(1)} disabled={activeIndex === steps.length - 1}>
              下一步
              <ArrowRight size={17} />
            </button>
          </div>
        </header>

        <div className="progress-track">
          <div style={{ width: `${((activeIndex + 1) / steps.length) * 100}%` }} />
        </div>

        <section className="content-grid">
          <div className="stage-panel">
            {statusMessage && <div className="status-banner">{statusMessage}</div>}
            {activeStep === "brief" && (
              <BriefStep
                topic={topic}
                setTopic={setTopic}
                platform={platform}
                setPlatform={setPlatform}
                style={style}
                setStyle={setStyle}
                duration={duration}
                setDuration={setDuration}
              />
            )}
            {activeStep === "script" && (
              <ScriptStep
                script={script}
                setScript={setScript}
                generateScriptWithAi={generateScriptWithAi}
                generateStoryboardWithAi={generateStoryboardWithAi}
                isGenerating={busyAction === "script"}
                isStoryboarding={busyAction === "storyboard"}
              />
            )}
            {activeStep === "storyboard" && (
              <StoryboardStep
                scenes={scenes}
                updateScene={updateScene}
                splitStoryboardLocally={splitStoryboardLocally}
                generateStoryboardWithAi={generateStoryboardWithAi}
                isGenerating={busyAction === "storyboard"}
              />
            )}
            {activeStep === "assets" && (
              <AssetsStep
                scenes={scenes}
                updateScene={updateScene}
                enrichStoryboardWithAi={enrichStoryboardWithAi}
                searchMaterialForScene={searchMaterialForScene}
                batchSearchMaterials={batchSearchMaterials}
                batchDownloadMaterials={batchDownloadMaterials}
                downloadMaterialForScene={downloadMaterialForScene}
                busyAction={busyAction}
              />
            )}
            {activeStep === "voice" && (
              <VoiceStep
                voice={voice}
                setVoice={setVoice}
                scenes={scenes}
                settings={settings}
                generateVoiceWithMimo={generateVoiceWithMimo}
                isGenerating={busyAction === "voice"}
                voiceAudioUrl={voiceAudioUrl}
              />
            )}
            {activeStep === "subtitles" && (
              <SubtitleStep
                subtitleStyle={subtitleStyle}
                setSubtitleStyle={setSubtitleStyle}
                scenes={scenes}
                generateSubtitlesFile={generateSubtitlesFile}
                isGenerating={busyAction === "subtitles"}
                subtitleUrl={subtitleUrl}
              />
            )}
            {activeStep === "music" && <MusicStep music={music} setMusic={setMusic} />}
            {activeStep === "preview" && (
              <PreviewStep
                scenes={scenes}
                voice={voice}
                subtitleStyle={subtitleStyle}
                music={music}
                voiceAudioUrl={voiceAudioUrl}
                subtitleUrl={subtitleUrl}
                finalVideoUrl={finalVideoUrl}
                renderVideo={renderVideo}
                isRendering={busyAction === "render"}
              />
            )}
            {activeStep === "export" && (
              <ExportStep
                platform={platform}
                duration={duration}
                saveProject={saveProject}
                isSaving={busyAction === "save"}
                projectId={projectId}
                finalVideoUrl={finalVideoUrl}
              />
            )}
          </div>

          <ProjectSummary
            topic={topic}
            platform={platform}
            style={style}
            duration={duration}
            sceneCount={scenes.length}
            totalDuration={totalDuration}
            voice={voice}
            subtitleStyle={subtitleStyle}
            music={music}
            projectId={projectId || "未保存"}
          />
        </section>
      </main>
      {settingsOpen && (
        <SettingsDrawer
          settings={settings}
          setSettings={setSettings}
          onClose={() => setSettingsOpen(false)}
        />
      )}
    </div>
  );
}

function ProjectManager({
  projects,
  message,
  createProject,
  openProject,
  deleteProject,
}: {
  projects: LocalProject[];
  message: string;
  createProject: () => void;
  openProject: (project: LocalProject) => void;
  deleteProject: (projectId: string) => void;
}) {
  return (
    <main className="project-manager-shell">
      <section className="project-manager-hero">
        <div className="brand-mark">
          <Clapperboard size={24} />
        </div>
        <div>
          <p className="eyebrow">本地项目库</p>
          <h1>AI Video Workbench</h1>
          <p>先创建或打开一个本地项目，再进入文案、分镜、配音、素材和渲染流程。</p>
        </div>
        <button className="primary-button" onClick={createProject}>
          <Plus size={18} />
          新建项目
        </button>
      </section>

      {message && <div className="status-banner">{message}</div>}

      <section className="project-library">
        <div className="section-heading">
          <FolderOpen size={22} />
          <div>
            <h2>项目管理</h2>
            <p>项目草稿保存在当前浏览器的 IndexedDB 中，素材和成片仍会写入本地后端项目目录。</p>
          </div>
        </div>

        {projects.length === 0 ? (
          <div className="empty-projects">
            <h3>还没有本地项目</h3>
            <p>创建项目后，系统才会开放后续视频制作步骤。</p>
            <button className="primary-button" onClick={createProject}>
              <Plus size={18} />
              创建第一个项目
            </button>
          </div>
        ) : (
          <div className="project-grid">
            {projects.map((project) => {
              const state = project.state;
              const stepLabel = steps.find((step) => step.id === state.activeStep)?.label || "选题";
              return (
                <article className="project-card" key={project.id}>
                  <div>
                    <div className="project-card-topline">
                      <span>{stepLabel}</span>
                      <span>{state.scenes.length} 个分镜</span>
                    </div>
                    <h3>{project.name}</h3>
                    <p>{state.topic || "尚未填写选题"}</p>
                  </div>
                  <dl className="project-meta">
                    <div>
                      <dt>更新</dt>
                      <dd>{new Date(project.updatedAt).toLocaleString("zh-CN")}</dd>
                    </div>
                    <div>
                      <dt>平台</dt>
                      <dd>{state.platform}</dd>
                    </div>
                    <div>
                      <dt>成片</dt>
                      <dd>{state.finalVideoUrl ? "已生成" : "未生成"}</dd>
                    </div>
                  </dl>
                  <div className="button-row spread">
                    <button className="primary-button" onClick={() => openProject(project)}>
                      <FolderOpen size={16} />
                      打开项目
                    </button>
                    <button className="secondary-button danger-button" onClick={() => deleteProject(project.id)}>
                      <Trash2 size={16} />
                      删除
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}

function BriefStep(props: {
  topic: string;
  setTopic: (value: string) => void;
  platform: string;
  setPlatform: (value: string) => void;
  style: string;
  setStyle: (value: string) => void;
  duration: string;
  setDuration: (value: string) => void;
}) {
  return (
    <div className="step-page">
      <div className="section-heading">
        <Sparkles size={22} />
        <div>
          <h2>你要做什么视频？</h2>
          <p>先确定目标，后面的文案、分镜和素材都会围绕它生成。</p>
        </div>
      </div>
      <label className="field full">
        <span>视频主题</span>
        <textarea value={props.topic} onChange={(event) => props.setTopic(event.target.value)} rows={4} />
      </label>
      <div className="form-grid">
        <SelectField label="发布平台" value={props.platform} onChange={props.setPlatform} options={["抖音", "小红书", "视频号", "YouTube Shorts", "TikTok"]} />
        <SelectField label="内容风格" value={props.style} onChange={props.setStyle} options={["干货", "故事", "情绪", "科普", "带货", "观点"]} />
        <SelectField label="目标时长" value={props.duration} onChange={props.setDuration} options={["15 秒", "30 秒", "60 秒", "自定义"]} />
        <SelectField label="画面比例" value="9:16 竖屏" onChange={() => undefined} options={["9:16 竖屏", "16:9 横屏", "1:1 方形"]} />
      </div>
    </div>
  );
}

function ScriptStep({
  script,
  setScript,
  generateScriptWithAi,
  generateStoryboardWithAi,
  isGenerating,
  isStoryboarding,
}: {
  script: string;
  setScript: (value: string) => void;
  generateScriptWithAi: () => void;
  generateStoryboardWithAi: () => void;
  isGenerating: boolean;
  isStoryboarding: boolean;
}) {
  return (
    <div className="step-page">
      <div className="section-heading">
        <FileText size={22} />
        <div>
          <h2>这条视频说什么？</h2>
          <p>文案可以 AI 生成，也可以手动打磨。确认后再拆成分镜。</p>
        </div>
      </div>
      <label className="field full">
        <span>口播文案</span>
        <textarea className="script-editor" value={script} onChange={(event) => setScript(event.target.value)} rows={12} />
      </label>
      <div className="button-row">
        <button className="secondary-button" onClick={generateScriptWithAi} disabled={isGenerating}>
          <RefreshCw size={16} />
          {isGenerating ? "生成中..." : "AI 生成文案"}
        </button>
        <button className="secondary-button" onClick={generateStoryboardWithAi} disabled={isStoryboarding}>
          <Scissors size={16} />
          {isStoryboarding ? "拆分中..." : "AI 拆分镜"}
        </button>
      </div>
    </div>
  );
}

function StoryboardStep({
  scenes,
  updateScene,
  splitStoryboardLocally,
  generateStoryboardWithAi,
  isGenerating,
}: {
  scenes: Scene[];
  updateScene: <K extends keyof Scene>(id: number, key: K, value: Scene[K]) => void;
  splitStoryboardLocally: () => void;
  generateStoryboardWithAi: () => void;
  isGenerating: boolean;
}) {
  return (
    <div className="step-page">
      <div className="section-heading">
        <Scissors size={22} />
        <div>
          <h2>每句话配什么画面？</h2>
          <p>这里先把文案拆成可编辑的单句分镜，真实时长会在配音步骤自动写回。</p>
        </div>
      </div>
      <div className="button-row">
        <button className="secondary-button" onClick={generateStoryboardWithAi} disabled={isGenerating}>
          <RefreshCw size={16} />
          {isGenerating ? "生成中..." : "AI 重新拆分"}
        </button>
        <button className="secondary-button" onClick={splitStoryboardLocally}>
          <Scissors size={16} />
          本地按句拆分
        </button>
      </div>
      <div className="scene-list">
        {scenes.map((scene) => (
          <article className="scene-card" key={scene.id}>
            <div className="scene-index">{scene.id}</div>
            <label className="field">
              <span>旁白</span>
              <textarea value={scene.voiceText} onChange={(event) => updateScene(scene.id, "voiceText", event.target.value)} rows={3} />
            </label>
            <label className="field">
              <span>画面描述</span>
              <textarea value={scene.visual} onChange={(event) => updateScene(scene.id, "visual", event.target.value)} rows={3} />
            </label>
            <label className="field compact">
              <span>音频时长</span>
              <input type="number" value={scene.duration} min={0} step={0.1} onChange={(event) => updateScene(scene.id, "duration", Number(event.target.value))} />
            </label>
          </article>
        ))}
      </div>
    </div>
  );
}

function AssetsStep({
  scenes,
  updateScene,
  enrichStoryboardWithAi,
  searchMaterialForScene,
  batchSearchMaterials,
  batchDownloadMaterials,
  downloadMaterialForScene,
  busyAction,
}: {
  scenes: Scene[];
  updateScene: <K extends keyof Scene>(id: number, key: K, value: Scene[K]) => void;
  enrichStoryboardWithAi: () => void;
  searchMaterialForScene: (scene: Scene) => void;
  batchSearchMaterials: () => void;
  batchDownloadMaterials: () => void;
  downloadMaterialForScene: (scene: Scene) => void;
  busyAction: string;
}) {
  return (
    <div className="step-page">
      <div className="section-heading">
        <Image size={22} />
        <div>
          <h2>画面素材用什么？</h2>
          <p>每个镜头可以独立搜索、替换和锁定，满意的素材不会被后续重生成覆盖。</p>
        </div>
      </div>
      <div className="button-row">
        <button className="primary-button" onClick={enrichStoryboardWithAi} disabled={busyAction === "enrich"}>
          <Sparkles size={17} />
          {busyAction === "enrich" ? "生成中..." : "AI 生成画面和搜索词"}
        </button>
        <button className="secondary-button" onClick={batchSearchMaterials} disabled={busyAction === "batch-assets"}>
          <RefreshCw size={17} />
          {busyAction === "batch-assets" ? "批量搜索中..." : "批量搜索素材"}
        </button>
        <button className="secondary-button" onClick={batchDownloadMaterials} disabled={busyAction === "batch-downloads"}>
          <Download size={17} />
          {busyAction === "batch-downloads" ? "批量下载中..." : "批量下载素材"}
        </button>
      </div>
      <div className="asset-grid">
        {scenes.map((scene) => (
          <article className="asset-card" key={scene.id}>
            <div className="asset-preview">
              <Film size={28} />
              <span>Scene {scene.id}</span>
            </div>
            <label className="field">
              <span>画面描述</span>
              <textarea value={scene.visual} onChange={(event) => updateScene(scene.id, "visual", event.target.value)} rows={3} />
            </label>
            <label className="field">
              <span>搜索词</span>
              <input value={scene.keywords} onChange={(event) => updateScene(scene.id, "keywords", event.target.value)} />
            </label>
            <label className="field">
              <span>当前素材</span>
              <input value={scene.asset} onChange={(event) => updateScene(scene.id, "asset", event.target.value)} />
            </label>
            {scene.localAssetUrl && (
              <video className="asset-video-preview" src={scene.localAssetUrl} controls muted />
            )}
            <div className="button-row spread">
              <button
                className="secondary-button"
                onClick={() => searchMaterialForScene(scene)}
                disabled={busyAction === `asset-${scene.id}` || scene.locked}
              >
                <RefreshCw size={15} />
                {busyAction === `asset-${scene.id}` ? "搜索中..." : "搜索"}
              </button>
              <button
                className="secondary-button"
                onClick={() => downloadMaterialForScene(scene)}
                disabled={busyAction === "batch-downloads" || busyAction === `download-${scene.id}` || !scene.assetUrl}
              >
                <Download size={15} />
                {busyAction === `download-${scene.id}` ? "下载中..." : "下载"}
              </button>
              <button
                className={`lock-button ${scene.locked ? "locked" : ""}`}
                onClick={() => updateScene(scene.id, "locked", !scene.locked)}
              >
                {scene.locked ? "已锁定" : "锁定"}
              </button>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}

function VoiceStep({
  voice,
  setVoice,
  scenes,
  settings,
  generateVoiceWithMimo,
  isGenerating,
  voiceAudioUrl,
}: {
  voice: string;
  setVoice: (value: string) => void;
  scenes: Scene[];
  settings: AppSettings;
  generateVoiceWithMimo: () => void;
  isGenerating: boolean;
  voiceAudioUrl: string;
}) {
  return (
    <div className="step-page">
      <div className="section-heading">
        <Mic2 size={22} />
        <div>
          <h2>谁来说这段内容？</h2>
          <p>配音先做整体选择，再允许逐镜头试听和微调停顿。</p>
        </div>
      </div>
      <div className="form-grid">
        <SelectField label="音色" value={voice} onChange={setVoice} options={["温和女声", "沉稳男声", "活力女声", "纪录片男声"]} />
        <SelectField label="语速" value="1.0x" onChange={() => undefined} options={["0.9x", "1.0x", "1.1x", "1.2x"]} />
      </div>
      <div className="voice-provider-panel">
        <div>
          <strong>{settings.ttsProvider}</strong>
          <span>模型：{settings.mimoTtsModel}，音色：{settings.mimoVoice}</span>
        </div>
        <button className="primary-button" onClick={generateVoiceWithMimo} disabled={isGenerating}>
          <Mic2 size={17} />
          {isGenerating ? "合成中..." : "按分镜生成 MiMo 配音"}
        </button>
      </div>
      {voiceAudioUrl && (
        <div className="audio-preview">
          <audio src={voiceAudioUrl} controls />
        </div>
      )}
      <div className="timeline-list">
        {scenes.map((scene) => (
          <div className="timeline-row" key={scene.id}>
            {scene.audioUrl ? (
              <audio src={scene.audioUrl} controls />
            ) : (
              <button className="icon-button" title="未生成音频">
                <Play size={16} />
              </button>
            )}
            <span>{scene.voiceText}</span>
            <strong>{Number(scene.duration || 0).toFixed(1)}s</strong>
          </div>
        ))}
      </div>
    </div>
  );
}

function SubtitleStep({
  subtitleStyle,
  setSubtitleStyle,
  scenes,
  generateSubtitlesFile,
  isGenerating,
  subtitleUrl,
}: {
  subtitleStyle: string;
  setSubtitleStyle: (value: string) => void;
  scenes: Scene[];
  generateSubtitlesFile: () => void;
  isGenerating: boolean;
  subtitleUrl: string;
}) {
  return (
    <div className="step-page">
      <div className="section-heading">
        <Subtitles size={22} />
        <div>
          <h2>字幕怎么显示？</h2>
          <p>字幕样式要实时预览，文字本身也应该能逐句编辑。</p>
        </div>
      </div>
      <SelectField label="字幕样式" value={subtitleStyle} onChange={setSubtitleStyle} options={["白字黑描边", "黑字白底", "黄字黑底", "品牌蓝强调"]} />
      <div className="button-row">
        <button className="primary-button" onClick={generateSubtitlesFile} disabled={isGenerating}>
          <Subtitles size={17} />
          {isGenerating ? "生成中..." : "生成 SRT 字幕文件"}
        </button>
        {subtitleUrl && (
          <a className="text-link" href={subtitleUrl} target="_blank" rel="noreferrer">
            打开 subtitles.srt
          </a>
        )}
      </div>
      <div className="phone-preview">
        <div className="phone-video">
          <span className="subtitle-sample">{scenes[0]?.subtitleText}</span>
        </div>
      </div>
    </div>
  );
}

function MusicStep({ music, setMusic }: { music: string; setMusic: (value: string) => void }) {
  return (
    <div className="step-page">
      <div className="section-heading">
        <Music2 size={22} />
        <div>
          <h2>氛围是什么？</h2>
          <p>背景音乐应该服务于内容节奏，而不是生成结束时随便混进去。</p>
        </div>
      </div>
      <div className="music-options">
        {["无音乐", "轻快电子", "温暖钢琴", "科技氛围", "上传本地音乐"].map((item) => (
          <button className={`choice-card ${music === item ? "selected" : ""}`} key={item} onClick={() => setMusic(item)}>
            <Music2 size={20} />
            {item}
          </button>
        ))}
      </div>
    </div>
  );
}

function PreviewStep({
  scenes,
  voice,
  subtitleStyle,
  music,
  voiceAudioUrl,
  subtitleUrl,
  finalVideoUrl,
  renderVideo,
  isRendering,
}: {
  scenes: Scene[];
  voice: string;
  subtitleStyle: string;
  music: string;
  voiceAudioUrl: string;
  subtitleUrl: string;
  finalVideoUrl: string;
  renderVideo: () => void;
  isRendering: boolean;
}) {
  const readyScenes = scenes.filter(
    (scene) => scene.localAssetFile && scene.audioFile && scene.subtitleText && Number(scene.duration || 0) > 0
  ).length;

  return (
    <div className="step-page">
      <div className="section-heading">
        <Play size={22} />
        <div>
          <h2>渲染并检查成片</h2>
          <p>先生成最终视频，再在这里检查时间轴、字幕、配音和素材。</p>
        </div>
      </div>
      <div className="button-row">
        <button className="primary-button" onClick={renderVideo} disabled={isRendering}>
          <Download size={17} />
          {isRendering ? "渲染中..." : "开始渲染"}
        </button>
        {finalVideoUrl && (
          <a className="text-link" href={finalVideoUrl} target="_blank" rel="noreferrer">
            打开 final.mp4
          </a>
        )}
      </div>
      <div className="preview-layout">
        <div className="large-preview">
          {finalVideoUrl ? (
            <video src={finalVideoUrl} controls />
          ) : (
            <>
              <Play size={46} />
              <span>点击开始渲染后预览</span>
            </>
          )}
        </div>
        <div className="track-panel">
          <div className="preview-check-header">
            <div>
              <strong>渲染检查</strong>
              <span>{readyScenes} / {scenes.length} 个分镜就绪</span>
            </div>
          </div>
          <p>配音：{voice}</p>
          <p>字幕：{subtitleStyle}</p>
          <p>音乐：{music}</p>
          {voiceAudioUrl && <audio src={voiceAudioUrl} controls />}
          {subtitleUrl && (
            <a className="text-link" href={subtitleUrl} target="_blank" rel="noreferrer">
              subtitles.srt
            </a>
          )}
          <div className="preview-check-list">
            {scenes.map((scene) => {
              const checks = [
                { label: "素材", ok: Boolean(scene.localAssetFile) },
                { label: "音频", ok: Boolean(scene.audioFile) },
                { label: "字幕", ok: Boolean(scene.subtitleText) },
                { label: `${Number(scene.duration || 0).toFixed(1)}s`, ok: Number(scene.duration || 0) > 0 },
              ];
              return (
                <article className="preview-check-item" key={scene.id}>
                  <div>
                    <strong>Scene {scene.id}</strong>
                    <span>{scene.voiceText}</span>
                  </div>
                  <div className="check-pills">
                    {checks.map((check) => (
                      <span className={check.ok ? "check-pill ok" : "check-pill missing"} key={check.label}>
                        {check.label}
                      </span>
                    ))}
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

function ExportStep({
  platform,
  duration,
  saveProject,
  isSaving,
  projectId,
  finalVideoUrl,
}: {
  platform: string;
  duration: string;
  saveProject: () => void;
  isSaving: boolean;
  projectId: string;
  finalVideoUrl: string;
}) {
  return (
    <div className="step-page">
      <div className="section-heading">
        <Download size={22} />
        <div>
          <h2>生成和发布</h2>
          <p>导出阶段只保留成片相关设置，同时生成标题、简介和标签。</p>
        </div>
      </div>
      <div className="export-card">
        <h3>{platform} 竖屏视频</h3>
        <p>预计时长：{duration}，输出：1080 x 1920，编码：H.264</p>
        <p>项目 ID：{projectId || "尚未保存"}</p>
        <button className="secondary-button wide" onClick={saveProject} disabled={isSaving}>
          <Check size={17} />
          {isSaving ? "保存中..." : "保存项目"}
        </button>
        {finalVideoUrl && (
          <a className="text-link" href={finalVideoUrl} target="_blank" rel="noreferrer">
            打开 final.mp4
          </a>
        )}
      </div>
    </div>
  );
}

function SelectField({ label, value, onChange, options }: { label: string; value: string; onChange: (value: string) => void; options: string[] }) {
  return (
    <label className="field">
      <span>{label}</span>
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        {options.map((option) => (
          <option key={option}>{option}</option>
        ))}
      </select>
    </label>
  );
}

function ProjectSummary(props: {
  topic: string;
  platform: string;
  style: string;
  duration: string;
  sceneCount: number;
  totalDuration: number;
  voice: string;
  subtitleStyle: string;
  music: string;
  projectId: string;
}) {
  return (
    <aside className="summary-panel">
      <h2>项目摘要</h2>
      <div className="summary-topic">{props.topic}</div>
      <dl>
        <div>
          <dt>平台</dt>
          <dd>{props.platform}</dd>
        </div>
        <div>
          <dt>风格</dt>
          <dd>{props.style}</dd>
        </div>
        <div>
          <dt>目标时长</dt>
          <dd>{props.duration}</dd>
        </div>
        <div>
          <dt>分镜</dt>
          <dd>{props.sceneCount} 个 / {props.totalDuration}s</dd>
        </div>
        <div>
          <dt>项目</dt>
          <dd>{props.projectId}</dd>
        </div>
        <div>
          <dt>配音</dt>
          <dd>{props.voice}</dd>
        </div>
        <div>
          <dt>字幕</dt>
          <dd>{props.subtitleStyle}</dd>
        </div>
        <div>
          <dt>音乐</dt>
          <dd>{props.music}</dd>
        </div>
      </dl>
    </aside>
  );
}

function SettingsDrawer({
  settings,
  setSettings,
  onClose,
}: {
  settings: AppSettings;
  setSettings: React.Dispatch<React.SetStateAction<AppSettings>>;
  onClose: () => void;
}) {
  const update = (key: keyof typeof settings, value: string) => {
    setSettings((current) => ({ ...current, [key]: value }));
  };

  return (
    <div className="settings-overlay" role="dialog" aria-modal="true" aria-label="模型与素材源设置">
      <div className="settings-backdrop" onClick={onClose} />
      <aside className="settings-drawer">
        <header className="settings-header">
          <div>
            <p className="eyebrow">全局设置</p>
            <h2>模型与素材源</h2>
          </div>
          <button className="ghost-button" onClick={onClose}>关闭</button>
        </header>

        <div className="settings-section">
          <h3>文案模型</h3>
          <SelectField
            label="模型提供商"
            value={settings.llmProvider}
            onChange={(value) => update("llmProvider", value)}
            options={["OpenAI Compatible", "Ollama", "OpenAI", "DeepSeek", "Moonshot", "Gemini"]}
          />
          <label className="field">
            <span>Base URL</span>
            <input value={settings.baseUrl} onChange={(event) => update("baseUrl", event.target.value)} />
          </label>
          <label className="field">
            <span>模型名称</span>
            <input value={settings.modelName} onChange={(event) => update("modelName", event.target.value)} />
          </label>
          <label className="field">
            <span>API Key</span>
            <input type="password" value={settings.apiKey} onChange={(event) => update("apiKey", event.target.value)} />
          </label>
        </div>

        <div className="settings-section">
          <h3>素材源</h3>
          <SelectField
            label="默认素材策略"
            value={settings.materialSource}
            onChange={(value) => update("materialSource", value)}
            options={["Pexels + 本地素材", "Pixabay + 本地素材", "仅本地素材", "AI 生成图片"]}
          />
          <label className="field">
            <span>Pexels API Key</span>
            <input value={settings.pexelsKey} onChange={(event) => update("pexelsKey", event.target.value)} placeholder="可留空，后续接入时校验" />
          </label>
          <label className="field">
            <span>Pixabay API Key</span>
            <input value={settings.pixabayKey} onChange={(event) => update("pixabayKey", event.target.value)} placeholder="可留空，后续接入时校验" />
          </label>
        </div>

        <div className="settings-section">
          <h3>声音与输出</h3>
          <SelectField
            label="默认 TTS"
            value={settings.ttsProvider}
            onChange={(value) => update("ttsProvider", value)}
            options={["Xiaomi MiMo TTS", "Edge TTS", "Azure TTS", "SiliconFlow", "自定义音频"]}
          />
          <SelectField
            label="MiMo TTS 模型"
            value={settings.mimoTtsModel}
            onChange={(value) => update("mimoTtsModel", value)}
            options={["mimo-v2.5-tts", "mimo-v2.5-tts-voicedesign", "mimo-v2.5-tts-voiceclone"]}
          />
          <SelectField
            label="MiMo 预置音色"
            value={settings.mimoVoice}
            onChange={(value) => update("mimoVoice", value)}
            options={["冰糖", "茉莉", "苏打", "白桦", "mimo_default", "Mia", "Chloe", "Milo", "Dean"]}
          />
          <label className="field">
            <span>MiMo API Key</span>
            <input type="password" value={settings.mimoApiKey} onChange={(event) => update("mimoApiKey", event.target.value)} />
          </label>
          <label className="field">
            <span>MiMo 风格指令</span>
            <textarea value={settings.mimoVoiceInstruction} onChange={(event) => update("mimoVoiceInstruction", event.target.value)} rows={4} />
          </label>
          <label className="field">
            <span>输出目录</span>
            <input value={settings.outputPath} onChange={(event) => update("outputPath", event.target.value)} />
          </label>
          <label className="field">
            <span>FFmpeg 路径</span>
            <input value={settings.ffmpegPath} onChange={(event) => update("ffmpegPath", event.target.value)} placeholder="留空时使用系统 PATH 中的 ffmpeg" />
          </label>
        </div>

        <footer className="settings-footer">
          <button className="secondary-button" onClick={onClose}>取消</button>
          <button className="primary-button" onClick={onClose}>
            <Check size={17} />
            保存设置
          </button>
        </footer>
      </aside>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
