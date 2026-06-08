# AI Video Workbench

AI Video Workbench is a local-first short video production tool. It turns a topic into a script, splits the script into storyboard scenes, generates per-scene voice-over, searches and downloads stock footage, creates subtitles, renders a vertical video, and keeps local project drafts in IndexedDB.

The current UI and workflow are designed for step-by-step short video creation: every major operation has its own page, and users must create or open a local project before entering the production flow.

## Project Origin

This project was inspired by MoneyPrinterTurbo. AI Video Workbench keeps the idea of an AI-assisted short video generation pipeline, while rebuilding the interaction model around local project management, step-by-step production pages, per-scene timing, and a redesigned UI.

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

## Tech Stack

- React 19
- Vite
- TypeScript
- Node.js HTTP server
- IndexedDB for local project drafts
- FFmpeg and ffprobe for media processing
- Xiaomi MiMo TTS API for voice synthesis
- Pexels and Pixabay APIs for material search
- faster-whisper for optional local transcription

## Requirements

- Node.js 20 or newer is recommended.
- FFmpeg and ffprobe must be installed or placed under `tools/ffmpeg`.
- For AI generation, provide an OpenAI-compatible local or remote model endpoint.
- For stock footage, provide a Pexels or Pixabay API key.
- For MiMo voice synthesis, provide a Xiaomi MiMo API key.
- For faster-whisper subtitles, place the model under `models/faster-whisper-large-v3` and install the Python dependencies separately.

Large local runtime folders are intentionally not committed:

- `node_modules/`
- `dist/`
- `storage/`
- `tools/`
- `models/`
- `.venv-whisper/`

## Installation

```bash
npm install
```

## Configuration

Copy the environment example if you want to configure server-side fallback values:

```bash
cp .env.example .env
```

Most settings can be configured inside the app through **模型与素材源设置**.

Do not commit real API keys. The default repository configuration leaves all keys blank.

## Development

Run the Vite development server:

```bash
npm run dev
```

Run the production build:

```bash
npm run build
```

Run the local Node server:

```bash
npm run start
```

By default, the app is served at:

```text
http://127.0.0.1:5180/
```

## FFmpeg Setup

The server first checks for FFmpeg under:

```text
tools/ffmpeg/ffmpeg-8.1.1-essentials_build/bin/ffmpeg.exe
```

If it is not found, it falls back to `ffmpeg` and `ffprobe` from the system PATH.

## faster-whisper Setup

The default local model path is:

```text
models/faster-whisper-large-v3
```

The server defaults to:

```text
.venv-whisper/Scripts/python.exe
```

Generated subtitle files can also fall back to scene timing when transcription is not available.

## Security Notes

This project is intended to run locally. Generated media, downloaded assets, and project snapshots are stored under `storage/`, which is ignored by Git.

Before publishing or sharing your fork, verify that no real API keys, generated videos, local models, downloaded assets, or private project files are committed.

## License

No license has been selected yet. Add a license before distributing this project for public reuse.
