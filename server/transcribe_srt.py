import argparse
import re
import sys
import traceback
from pathlib import Path

from faster_whisper import WhisperModel


def format_srt_time(seconds: float) -> str:
    milliseconds = max(0, round(seconds * 1000))
    hours = milliseconds // 3_600_000
    minutes = (milliseconds % 3_600_000) // 60_000
    secs = (milliseconds % 60_000) // 1000
    millis = milliseconds % 1000
    return f"{hours:02}:{minutes:02}:{secs:02},{millis:03}"


def visible_len(text: str) -> int:
    return len(re.sub(r"\s+", "", text))


def normalize_subtitle_text(text: str) -> str:
    return re.sub(r"[，。！？、；：,.!?;:]", "", re.sub(r"\s+", "", text.strip()))


def split_long_text(text: str, max_chars: int) -> list[str]:
    text = normalize_subtitle_text(text)
    if not text:
        return []
    if visible_len(text) <= max_chars:
        return [text]

    pieces = []
    buffer = ""
    for part in re.split(r"([，。！？、；,.!?;])", text):
        if not part:
            continue
        if re.fullmatch(r"[，。！？、；,.!?;]", part) and buffer:
            buffer = f"{buffer}{part}"
            continue
        candidate = f"{buffer}{part}"
        if visible_len(candidate) <= max_chars:
            buffer = candidate
            continue
        if buffer:
            pieces.append(buffer)
            buffer = part
        else:
            pieces.append(part)
            buffer = ""
    if buffer:
        pieces.append(buffer)

    chunks = []
    for piece in pieces:
        while visible_len(piece) > max_chars:
            chunks.append(piece[:max_chars])
            piece = piece[max_chars:]
        if piece:
            chunks.append(piece)
    merged = []
    for chunk in chunks:
        if re.fullmatch(r"[，。！？、；,.!?;]+", chunk) and merged:
            merged[-1] = f"{merged[-1]}{chunk}"
        else:
            merged.append(chunk)
    return merged


def wrap_chunk(text: str, max_line_chars: int, max_lines: int) -> str:
    return text


def split_segment(segment, max_chars: int, max_line_chars: int, max_lines: int):
    chunks = split_long_text(segment.text, max_chars)
    if not chunks:
        return []
    start = float(segment.start)
    end = max(float(segment.end), start + 0.2)
    total_chars = sum(max(1, visible_len(chunk)) for chunk in chunks)
    cursor = start
    results = []
    for index, chunk in enumerate(chunks):
        if index == len(chunks) - 1:
            chunk_end = end
        else:
            ratio = max(1, visible_len(chunk)) / total_chars
            chunk_end = min(end, cursor + (end - start) * ratio)
        results.append((cursor, chunk_end, wrap_chunk(chunk, max_line_chars, max_lines)))
        cursor = chunk_end
    return results


def main() -> int:
    parser = argparse.ArgumentParser(description="Transcribe audio to SRT with faster-whisper.")
    parser.add_argument("--model", required=True, help="Path to local faster-whisper model directory.")
    parser.add_argument("--audio", required=True, help="Path to audio file.")
    parser.add_argument("--output", required=True, help="Output SRT file path.")
    parser.add_argument("--language", default="zh", help="Language code.")
    parser.add_argument("--device", default="cpu", choices=["cpu", "cuda", "auto"], help="Inference device.")
    parser.add_argument("--compute-type", default="int8", help="faster-whisper compute_type.")
    parser.add_argument("--max-chars", type=int, default=12, help="Maximum visible characters per subtitle cue.")
    parser.add_argument("--max-line-chars", type=int, default=12, help="Maximum visible characters per line.")
    parser.add_argument("--max-lines", type=int, default=1, help="Maximum lines per subtitle cue.")
    args = parser.parse_args()

    model_path = Path(args.model)
    audio_path = Path(args.audio)
    output_path = Path(args.output)
    if not model_path.exists():
        raise FileNotFoundError(f"Model path does not exist: {model_path}")
    if not audio_path.exists():
        raise FileNotFoundError(f"Audio file does not exist: {audio_path}")

    device = "cpu" if args.device == "auto" else args.device
    try:
        model = WhisperModel(str(model_path), device=device, compute_type=args.compute_type)
    except Exception:
        if args.device == "auto":
            model = WhisperModel(str(model_path), device="cpu", compute_type="int8")
        else:
            raise

    segments, _ = model.transcribe(
        str(audio_path),
        language=args.language,
        vad_filter=True,
        beam_size=5,
        word_timestamps=False,
    )

    output_path.parent.mkdir(parents=True, exist_ok=True)
    lines = []
    index = 1
    for segment in segments:
        for start, end, text in split_segment(
            segment,
            max_chars=args.max_chars,
            max_line_chars=args.max_line_chars,
            max_lines=args.max_lines,
        ):
            lines.append(str(index))
            lines.append(f"{format_srt_time(start)} --> {format_srt_time(end)}")
            lines.append(text)
            lines.append("")
            index += 1

    output_path.write_text("\n".join(lines), encoding="utf-8")
    print(f"Wrote {index - 1} subtitle segments to {output_path}", file=sys.stderr)
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception:
        traceback.print_exc(file=sys.stderr)
        raise SystemExit(1)
