import os
from pathlib import Path

os.environ.setdefault("DOWNLOAD_API_KEY", "test-download-key")
os.environ.setdefault("TMPDIR", "/tmp/antilink-test")

import pytest
from fastapi.testclient import TestClient

import app as downloader


client = TestClient(downloader.app)


def test_health_is_public():
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json()["ok"] is True


def test_download_requires_bearer_key():
    response = client.post("/download", json={"url": "https://www.tiktok.com/@demo/video/123"})
    assert response.status_code == 401


def test_download_rejects_non_tiktok_host():
    response = client.post(
        "/download",
        json={"url": "https://example.com/video.mp4"},
        headers={"Authorization": "Bearer test-download-key"},
    )
    assert response.status_code == 400


def test_download_returns_file_and_cleans_temp_dir(monkeypatch, tmp_path):
    workdir = tmp_path / "job"
    workdir.mkdir()
    monkeypatch.setattr(downloader.tempfile, "mkdtemp", lambda **kwargs: str(workdir))

    class FakeYoutubeDL:
        def __init__(self, options):
            self.options = options

        def __enter__(self):
            return self

        def __exit__(self, *_args):
            return False

        def extract_info(self, _url, download):
            assert download is True
            output = self.options["outtmpl"].replace("%(id)s.%(ext)s", "sample.mp4")
            Path(output).write_bytes(b"fake-video")
            return {"id": "sample"}

    monkeypatch.setattr(downloader, "YoutubeDL", FakeYoutubeDL)
    response = client.post(
        "/download",
        json={"url": "https://www.tiktok.com/@demo/video/123"},
        headers={"Authorization": "Bearer test-download-key"},
    )
    assert response.status_code == 200
    assert response.content == b"fake-video"
    assert response.headers["content-type"].startswith("video/mp4")
    assert not workdir.exists()


def test_download_rejects_output_over_limit(monkeypatch, tmp_path):
    workdir = tmp_path / "large-job"
    workdir.mkdir()
    monkeypatch.setattr(downloader.tempfile, "mkdtemp", lambda **kwargs: str(workdir))
    monkeypatch.setattr(downloader, "MAX_FILE_BYTES", 4)

    class FakeYoutubeDL:
        def __init__(self, options):
            self.options = options

        def __enter__(self):
            return self

        def __exit__(self, *_args):
            return False

        def extract_info(self, _url, download):
            output = self.options["outtmpl"].replace("%(id)s.%(ext)s", "large.mp4")
            Path(output).write_bytes(b"12345")
            return {"id": "large"}

    monkeypatch.setattr(downloader, "YoutubeDL", FakeYoutubeDL)
    response = client.post(
        "/download",
        json={"url": "https://www.tiktok.com/@demo/video/123"},
        headers={"Authorization": "Bearer test-download-key"},
    )
    assert response.status_code == 502
    assert response.json()["detail"] == "Download failed; please retry later"
    assert not workdir.exists()
