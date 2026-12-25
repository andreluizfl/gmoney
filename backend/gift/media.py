# backend/gift/media.py
"""Redimensionamento e compressão das mídias do presente.

O presente aparece num quadro pequeno no site, então guardar o original
(foto de 12 MP, vídeo 4K) só consome disco e banda. Tudo que entra em
GiftMedia passa por aqui antes de ir para o storage:

- imagem estática -> WebP com o maior lado em IMAGE_MAX_SIDE (mantém transparência)
- GIF animado     -> preservado (recodificar frames quebraria a animação)
- vídeo           -> MP4/H.264 até VIDEO_MAX_SIDE + pôster WebP

Vídeo depende de ffmpeg/ffprobe no servidor. Sem eles o arquivo é aceito
como veio, respeitando apenas tamanho e duração.
"""
from __future__ import annotations

import io
import json
import logging
import mimetypes
import re
import shutil
import subprocess
import tempfile
import uuid
from pathlib import Path

from PIL import Image, ImageOps, UnidentifiedImageError

logger = logging.getLogger(__name__)

IMAGE_MAX_SIDE = 960          # px no maior lado
IMAGE_QUALITY = 82            # WebP
POSTER_MAX_SIDE = 640
POSTER_QUALITY = 78
VIDEO_MAX_SIDE = 720          # px no maior lado
VIDEO_CRF = 28
VIDEO_AUDIO_BITRATE = "96k"
VIDEO_MAX_SECONDS = 30
FFMPEG_TIMEOUT = 600          # s


class MediaError(Exception):
    """Falha de mídia com mensagem pronta para o usuário."""


# --------------------------------------------------------------------------- #
# helpers
# --------------------------------------------------------------------------- #

def _stem(name: str) -> str:
    base = Path(name or "midia").stem.lower()
    base = re.sub(r"[^a-z0-9]+", "-", base).strip("-")
    return (base or "midia")[:40]


def _token() -> str:
    return uuid.uuid4().hex[:8]


def _ffmpeg() -> str | None:
    return shutil.which("ffmpeg")


def _ffprobe() -> str | None:
    return shutil.which("ffprobe")


def _normalize_mode(img: Image.Image) -> Image.Image:
    if img.mode in ("RGB", "RGBA"):
        return img
    if img.mode in ("P", "LA", "PA"):
        return img.convert("RGBA")
    return img.convert("RGB")


def _fit(img: Image.Image, max_side: int):
    w, h = img.size
    longest = max(w, h)
    if longest <= max_side:
        return img, False
    ratio = max_side / float(longest)
    return img.resize(
        (max(1, round(w * ratio)), max(1, round(h * ratio))), Image.LANCZOS
    ), True


def _encode_webp(img: Image.Image, quality: int) -> bytes:
    buf = io.BytesIO()
    img.save(buf, format="WEBP", quality=quality, method=6)
    return buf.getvalue()


# --------------------------------------------------------------------------- #
# imagem
# --------------------------------------------------------------------------- #

def process_image(raw: bytes, *, max_side: int = IMAGE_MAX_SIDE, quality: int = IMAGE_QUALITY):
    """bytes -> {"content", "width", "height", "resized"} em WebP."""
    try:
        with Image.open(io.BytesIO(raw)) as img:
            img.load()
            if getattr(img, "n_frames", 1) > 1:
                raise MediaError("Imagem animada: envie como GIF.")
            flat = _normalize_mode(ImageOps.exif_transpose(img))
            flat, resized = _fit(flat, max_side)
            return {
                "content": _encode_webp(flat, quality),
                "width": flat.width,
                "height": flat.height,
                "resized": resized,
            }
    except MediaError:
        raise
    except (UnidentifiedImageError, OSError, ValueError) as exc:
        raise MediaError("Arquivo de imagem inválido ou corrompido.") from exc


# --------------------------------------------------------------------------- #
# vídeo
# --------------------------------------------------------------------------- #

def probe_video(path: Path):
    """(duração em s, largura, altura) — None quando não há ffprobe."""
    ffprobe = _ffprobe()
    if not ffprobe:
        return None
    cmd = [
        ffprobe, "-v", "error", "-select_streams", "v:0",
        "-show_entries", "stream=width,height:format=duration",
        "-of", "json", str(path),
    ]
    try:
        out = subprocess.run(cmd, capture_output=True, timeout=60, check=True).stdout
        data = json.loads(out or b"{}")
    except (subprocess.SubprocessError, json.JSONDecodeError) as exc:
        logger.warning("ffprobe falhou em %s: %s", path, exc)
        return None
    streams = data.get("streams") or [{}]
    duration = data.get("format", {}).get("duration")
    try:
        return float(duration), int(streams[0].get("width") or 0), int(streams[0].get("height") or 0)
    except (TypeError, ValueError):
        return None


def transcode_video(path: Path, destination: Path, max_side: int = VIDEO_MAX_SIDE) -> None:
    ffmpeg = _ffmpeg()
    if not ffmpeg:
        raise MediaError("ffmpeg indisponível no servidor.")
    scale = (
        f"scale='min({max_side},iw)':'min({max_side},ih)':force_original_aspect_ratio=decrease,"
        "scale=trunc(iw/2)*2:trunc(ih/2)*2"
    )
    cmd = [
        ffmpeg, "-y", "-i", str(path), "-vf", scale,
        "-c:v", "libx264", "-preset", "medium", "-crf", str(VIDEO_CRF),
        "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-b:a", VIDEO_AUDIO_BITRATE, "-ac", "2",
        "-movflags", "+faststart", "-map_metadata", "-1",
        str(destination),
    ]
    try:
        subprocess.run(cmd, capture_output=True, timeout=FFMPEG_TIMEOUT, check=True)
    except subprocess.TimeoutExpired as exc:
        raise MediaError("Vídeo demorou demais para ser processado.") from exc
    except subprocess.SubprocessError as exc:
        stderr = getattr(exc, "stderr", b"") or b""
        logger.warning("ffmpeg falhou (%s): %s", path, stderr[-400:])
        raise MediaError("Não foi possível converter o vídeo.") from exc


def extract_poster(path: Path, destination: Path, second: float = 0.0, max_side: int = POSTER_MAX_SIDE) -> None:
    ffmpeg = _ffmpeg()
    if not ffmpeg:
        return
    scale = f"scale='min({max_side},iw)':'min({max_side},ih)':force_original_aspect_ratio=decrease"
    cmd = [
        ffmpeg, "-y", "-ss", f"{second:.2f}", "-i", str(path),
        "-frames:v", "1", "-vf", scale, str(destination),
    ]
    try:
        subprocess.run(cmd, capture_output=True, timeout=120, check=True)
    except subprocess.SubprocessError as exc:
        logger.warning("pôster não gerado para %s: %s", path, exc)


# --------------------------------------------------------------------------- #
# entrada única usada pelo modelo
# --------------------------------------------------------------------------- #

def optimize_upload(kind: str, file_obj, *, max_side: int | None = None):
    """Processa o arquivo enviado e devolve o que será gravado.

    Retorno: content (bytes), name, width, height, duration_ms, mime, poster.
    """
    file_obj.seek(0)
    raw = file_obj.read()
    if not raw:
        raise MediaError("Arquivo vazio.")

    original_name = getattr(file_obj, "name", "") or "midia"
    stem = _stem(original_name)
    suffix = _token()

    if kind == "gif":
        try:
            with Image.open(io.BytesIO(raw)) as img:
                width, height = img.size
        except (UnidentifiedImageError, OSError, ValueError) as exc:
            raise MediaError("GIF inválido ou corrompido.") from exc
        return {
            "content": raw,
            "name": f"{stem}-{suffix}.gif",
            "width": width,
            "height": height,
            "duration_ms": None,
            "mime": "image/gif",
            "poster": None,
        }

    if kind == "image":
        result = process_image(raw, max_side=max_side or IMAGE_MAX_SIDE)
        # já era pequena e o WebP ficou maior: preserva o original
        if not result["resized"] and len(result["content"]) >= len(raw):
            ext = Path(original_name).suffix.lower() or ".img"
            return {
                "content": raw,
                "name": f"{stem}-{suffix}{ext}",
                "width": result["width"],
                "height": result["height"],
                "duration_ms": None,
                "mime": mimetypes.guess_type(original_name)[0] or "image/*",
                "poster": None,
            }
        return {
            "content": result["content"],
            "name": f"{stem}-{suffix}.webp",
            "width": result["width"],
            "height": result["height"],
            "duration_ms": None,
            "mime": "image/webp",
            "poster": None,
        }

    if kind != "video":
        raise MediaError("Tipo de mídia desconhecido.")

    # ------------------------------- vídeo ------------------------------- #
    with tempfile.TemporaryDirectory(prefix="gift-video-") as tmp:
        tmpdir = Path(tmp)
        source = tmpdir / f"entrada{Path(original_name).suffix.lower() or '.mp4'}"
        source.write_bytes(raw)

        info = probe_video(source)
        if info and info[0] > VIDEO_MAX_SECONDS:
            raise MediaError(
                f"Vídeo de {info[0]:.0f}s: o limite é {VIDEO_MAX_SECONDS}s. "
                "Corte o clipe ou cadastre uma URL externa."
            )

        if not _ffmpeg():
            return {
                "content": raw,
                "name": f"{stem}-{suffix}{Path(original_name).suffix.lower() or '.mp4'}",
                "width": info[1] if info else None,
                "height": info[2] if info else None,
                "duration_ms": int(info[0] * 1000) if info else None,
                "mime": mimetypes.guess_type(original_name)[0] or "video/mp4",
                "poster": None,
            }

        output = tmpdir / "saida.mp4"
        transcode_video(source, output)

        duration_ms = None
        final_width = final_height = None
        final_info = probe_video(output)
        if final_info:
            duration_ms = int(final_info[0] * 1000)
            final_width, final_height = final_info[1], final_info[2]

        poster = None
        frame = tmpdir / "poster.jpg"
        extract_poster(source, frame, second=0.5 if (info and info[0] > 2) else 0.0)
        if frame.exists() and frame.stat().st_size:
            try:
                data = process_image(frame.read_bytes(), max_side=POSTER_MAX_SIDE, quality=POSTER_QUALITY)
                poster = (data["content"], f"{stem}-{suffix}.webp")
            except MediaError:
                poster = None

        return {
            "content": output.read_bytes(),
            "name": f"{stem}-{suffix}.mp4",
            "width": final_width,
            "height": final_height,
            "duration_ms": duration_ms,
            "mime": "video/mp4",
            "poster": poster,
        }