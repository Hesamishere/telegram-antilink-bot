import hmac
import logging
import os
import shutil
import tempfile
from pathlib import Path
from urllib.parse import urlparse

from fastapi import FastAPI, Header, HTTPException
from fastapi.responses import FileResponse
from pydantic import BaseModel, HttpUrl
from starlette.background import BackgroundTask
from yt_dlp import YoutubeDL

logger = logging.getLogger("antilink.downloader")
app = FastAPI(title="AntiLink yt-dlp Downloader", version="1.1.0")
API_KEY = os.environ.get("DOWNLOAD_API_KEY", "")
MAX_FILE_MB = int(os.environ.get("MAX_FILE_MB", "45"))
if not 1 <= MAX_FILE_MB <= 45:
    raise RuntimeError("MAX_FILE_MB must be between 1 and 45")
MAX_FILE_BYTES = MAX_FILE_MB * 1024 * 1024
TEMP_DIR = Path(os.environ.get("TMPDIR", "/tmp/antilink"))
TEMP_DIR.mkdir(parents=True, exist_ok=True)

if not API_KEY:
    raise RuntimeError("DOWNLOAD_API_KEY must be configured")


class DownloadRequest(BaseModel):
    url: HttpUrl


def require_key(authorization: str | None):
    supplied = authorization.removeprefix("Bearer ").strip() if authorization else ""
    if not supplied or not hmac.compare_digest(supplied.encode("utf-8"), API_KEY.encode("utf-8")):
        raise HTTPException(status_code=401, detail="Unauthorized")


def validate_tiktok_url(value: str):
    parsed = urlparse(value)
    host = (parsed.hostname or "").lower()
    if (
        parsed.scheme != "https"
        or parsed.username is not None
        or parsed.password is not None
        or parsed.port not in (None, 443)
        or not (host == "tiktok.com" or host.endswith(".tiktok.com"))
    ):
        raise HTTPException(status_code=400, detail="Only TikTok URLs are accepted")


@app.get("/health")
def health():
    return {"ok": True, "engine": "yt-dlp"}


@app.post("/download")
def download_video(payload: DownloadRequest, authorization: str | None = Header(default=None)):
    require_key(authorization)
    source_url = str(payload.url)
    validate_tiktok_url(source_url)

    workdir = tempfile.mkdtemp(prefix="antilink-", dir=str(TEMP_DIR))
    options = {
        "outtmpl": str(Path(workdir) / "%(id)s.%(ext)s"),
        "format": "best[ext=mp4]/best",
        "merge_output_format": "mp4",
        "recodevideo": "mp4",
        "noplaylist": True,
        "quiet": True,
        "no_warnings": True,
        "socket_timeout": 25,
        "retries": 2,
        "fragment_retries": 2,
        "max_filesize": MAX_FILE_BYTES,
        "restrictfilenames": True,
    }

    try:
        with YoutubeDL(options) as ydl:
            ydl.extract_info(source_url, download=True)

        candidates = [
            p for p in Path(workdir).iterdir()
            if p.is_file() and p.suffix.lower() in {".mp4", ".mkv", ".webm", ".mov"}
            and not p.name.endswith((".part", ".ytdl"))
        ]
        if not candidates:
            raise RuntimeError("yt-dlp did not produce a video file")

        video_path = max(candidates, key=lambda p: p.stat().st_size)
        size = video_path.stat().st_size
        if size <= 0:
            raise RuntimeError("Downloaded video is empty")
        if size > MAX_FILE_BYTES:
            raise RuntimeError(f"Video exceeds the {MAX_FILE_MB} MB limit")

        media_type = {
            ".mp4": "video/mp4",
            ".mkv": "video/x-matroska",
            ".webm": "video/webm",
            ".mov": "video/quicktime",
        }.get(video_path.suffix.lower(), "application/octet-stream")

        return FileResponse(
            path=str(video_path),
            media_type=media_type,
            filename="tiktok-video" + video_path.suffix.lower(),
            background=BackgroundTask(shutil.rmtree, workdir, ignore_errors=True),
            headers={"Cache-Control": "no-store"},
        )
    except HTTPException:
        shutil.rmtree(workdir, ignore_errors=True)
        raise
    except Exception as exc:
        shutil.rmtree(workdir, ignore_errors=True)
        logger.exception("yt-dlp download failed")
        raise HTTPException(status_code=502, detail="Download failed; please retry later")
