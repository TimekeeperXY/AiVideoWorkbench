# AI Video Workbench

AI Video Workbench 是一个本地优先的 AI 短视频生成工作台。它可以从选题开始，依次完成文案生成、文案拆分镜、分镜配音、素材搜索与下载、字幕生成、视频渲染和最终导出，并使用 IndexedDB 在浏览器本地保存项目草稿。

这个工具的核心设计目标是让短视频生成流程更清晰、更可控：每一个关键步骤都是独立页面，用户必须先创建或打开本地项目，才能进入具体的视频制作流程。

## 项目来源

本项目灵感来源于 MoneyPrinterTurbo。AI Video Workbench 保留了 AI 辅助生成短视频流水线的思路，并围绕本地项目管理、分步骤创作界面、按分镜音频时长对齐画面、素材批量处理和 UI 体验进行了重新设计。

这是一个独立实验项目，重点是对生成逻辑进行优化和对 UI 进行重构，并不是 MoneyPrinterTurbo 的官方版本。

## 主要功能

- 基于 IndexedDB 的本地项目库
- 创建项目后才能进入具体视频制作流程
- 分步骤短视频生产界面
- 选题、平台、风格、目标时长设置
- 通过 OpenAI-compatible 接口生成 AI 文案
- AI 拆分镜，把文案拆成单句分镜
- 使用小米 MiMo TTS 为每个分镜生成配音
- 根据每个分镜的真实音频时长决定画面时长
- AI 生成画面描述和素材搜索关键词
- 支持 Pexels / Pixabay 素材搜索
- 支持批量搜索素材和批量下载素材
- 支持生成 SRT 字幕文件
- 字幕支持去除标点、单行短字幕呈现
- 可选 faster-whisper 本地转写字幕
- 基于 FFmpeg 渲染最终视频，并烧录字幕
- 本地保存生成的素材、音频、字幕和最终视频

## 工作流程

1. 创建或打开本地项目。
2. 填写视频主题、发布平台、内容风格和目标时长。
3. 生成或手动编辑口播文案。
4. 将文案拆分成单句分镜。
5. 按分镜生成配音，并读取每段音频的真实时长。
6. 根据分镜内容生成画面描述和素材搜索词。
7. 搜索并下载匹配素材。
8. 生成字幕文件。
9. 在预览页开始渲染最终视频。
10. 导出或打开最终成片。

## 技术栈

- React 19
- Vite
- TypeScript
- Node.js HTTP Server
- IndexedDB 本地项目存储
- FFmpeg / ffprobe 媒体处理
- 小米 MiMo TTS 语音合成
- Pexels / Pixabay 素材搜索
- faster-whisper 可选本地语音转写

## 运行要求

- 推荐使用 Node.js 20 或更高版本。
- 需要安装 FFmpeg 和 ffprobe，或将它们放到 `tools/ffmpeg` 目录。
- AI 文案和分镜生成需要提供 OpenAI-compatible 的本地或远程模型接口。
- 素材搜索需要提供 Pexels 或 Pixabay API Key。
- 小米 MiMo TTS 语音合成需要提供 MiMo API Key。
- 如果要使用 faster-whisper 字幕转写，需要将模型放在 `models/faster-whisper-large-v3`，并单独安装 Python 依赖。

以下本地运行目录不会提交到 Git：

- `node_modules/`
- `dist/`
- `storage/`
- `tools/`
- `models/`
- `.venv-whisper/`

## 安装

```bash
npm install
```

## 配置

如果希望配置服务端环境变量，可以复制示例文件：

```bash
cp .env.example .env
```

大部分配置可以在应用内通过 **模型与素材源设置** 完成。

请不要提交真实 API Key。仓库默认配置中所有密钥字段都保持为空。

## 开发与运行

启动 Vite 开发服务：

```bash
npm run dev
```

构建生产版本：

```bash
npm run build
```

启动本地 Node 服务：

```bash
npm run start
```

默认访问地址：

```text
http://127.0.0.1:5180/
```

## FFmpeg 配置

服务端会优先检查以下路径：

```text
tools/ffmpeg/ffmpeg-8.1.1-essentials_build/bin/ffmpeg.exe
```

如果没有找到，则会回退到系统 PATH 中的 `ffmpeg` 和 `ffprobe`。

## faster-whisper 配置

默认本地模型路径：

```text
models/faster-whisper-large-v3
```

默认 Python 虚拟环境路径：

```text
.venv-whisper/Scripts/python.exe
```

如果本地转写不可用，字幕生成可以回退到分镜时间线。

## 安全提示

本项目设计为本地运行。生成的视频、下载素材、音频、字幕和项目快照会存储在 `storage/` 目录，该目录已被 Git 忽略。

在公开或分享你的 fork 之前，请确认没有提交真实 API Key、生成视频、本地模型、下载素材或私人项目文件。

## License

暂未选择开源许可证。如果要将本项目用于正式公开分发，建议先补充明确的许可证。

---

# English Version

AI Video Workbench is a local-first short video production tool. It turns a topic into a script, splits the script into storyboard scenes, generates per-scene voice-over, searches and downloads stock footage, creates subtitles, renders a vertical video, and keeps local project drafts in IndexedDB.

The current UI and workflow are designed for step-by-step short video creation: every major operation has its own page, and users must create or open a local project before entering the production flow.

## Project Origin

This project was inspired by MoneyPrinterTurbo. AI Video Workbench keeps the idea of an AI-assisted short video generation pipeline, while rebuilding the interaction model around local project management, step-by-step production pages, per-scene timing, batch material operations, and a redesigned UI.

It is an independent experiment focused on workflow logic optimization and UI reconstruction, not an official MoneyPrinterTurbo release.

## Features

- Local project library powered by IndexedDB
- Step-based workflow for short video production
- Topic and brief setup
- AI script generation through OpenAI-compatible chat APIs
- AI storyboard splitting
- Per-scene voice generation with Xiaomi MiMo TTS
- Scene duration alignment based on generated audio
- AI visual description and stock footage search keywords
- Pexels and Pixabay video material search
- Batch material search and batch material download
- SRT subtitle generation with punctuation stripping and one-line subtitle chunks
- Optional faster-whisper transcription support
- FFmpeg-based final video rendering with subtitles burned in
- Local storage for generated assets, audio, subtitles, and final videos

## Workflow

1. Create or open a local project.
2. Enter the video topic, platform, style, and target duration.
3. Generate or edit the voice-over script.
4. Split the script into single-sentence storyboard scenes.
5. Generate per-scene voice-over and read real audio durations.
6. Generate scene visuals and stock-footage search terms.
7. Search and download matching materials.
8. Generate subtitles.
9. Render the final video on the preview page.
10. Export or open the final video.

## Development

```bash
npm install
npm run build
npm run start
```

Default local URL:

```text
http://127.0.0.1:5180/
```

Do not commit real API keys, generated videos, local models, downloaded assets, or private project files.
