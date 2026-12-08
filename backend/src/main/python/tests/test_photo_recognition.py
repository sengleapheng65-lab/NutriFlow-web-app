"""Access and upload checks for the vision service. No Groq calls are made."""

import importlib.util
import io
import os
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from PIL import Image

SECRET = "test-secret"


@pytest.fixture(scope="module")
def client():
    os.environ["GROQ_API_KEY"] = "test-groq-key"
    os.environ["VISION_API_SECRET"] = SECRET
    path = Path(__file__).resolve().parents[1] / "photo-recognition.py"
    spec = importlib.util.spec_from_file_location("photo_recognition", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return TestClient(module.app)


def png_bytes() -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", (4, 4), "white").save(buffer, format="PNG")
    return buffer.getvalue()


@pytest.mark.parametrize("path", ["/api/v1/nutrition", "/api/v1/nutrition-label"])
@pytest.mark.parametrize("headers", [{}, {"X-Vision-Api-Key": "wrong"}])
def test_rejects_callers_without_the_backend_secret(client, path, headers):
    files = {"file": ("meal.png", png_bytes(), "image/png")}
    assert client.post(path, files=files, headers=headers).status_code == 401


def test_rejects_files_that_are_not_images(client):
    files = {"file": ("notes.txt", b"hello", "text/plain")}
    response = client.post("/api/v1/nutrition", files=files, headers={"X-Vision-Api-Key": SECRET})
    assert response.status_code == 400


def test_rejects_unreadable_images(client):
    files = {"file": ("meal.png", b"not really a png", "image/png")}
    response = client.post("/api/v1/nutrition", files=files, headers={"X-Vision-Api-Key": SECRET})
    assert response.status_code == 400


def test_rejects_images_over_10_mb(client):
    files = {"file": ("meal.png", b"0" * (10 * 1024 * 1024 + 1), "image/png")}
    response = client.post("/api/v1/nutrition", files=files, headers={"X-Vision-Api-Key": SECRET})
    assert response.status_code == 413


def test_health_check_is_public(client):
    assert client.get("/health").json() == {"status": "ok"}
