"""InsightFace (RetinaFace + ArcFace) face enrollment and verification service."""
from __future__ import annotations

import base64
import json
from pathlib import Path
from typing import Any

EMBEDDINGS_FILE = Path(__file__).resolve().parents[2] / "face_embeddings.json"
_face_app: Any = None


def _get_face_app() -> Any:
    global _face_app
    if _face_app is not None:
        return _face_app
    try:
        from insightface.app import FaceAnalysis
    except ImportError as exc:
        raise RuntimeError(
            "InsightFace is not installed. Run: pip install insightface onnxruntime opencv-python-headless numpy"
        ) from exc

    app = FaceAnalysis(name="buffalo_l", providers=["CPUExecutionProvider"])
    app.prepare(ctx_id=0, det_size=(640, 640))
    _face_app = app
    return _face_app


def _decode_image(image_base64: str) -> Any:
    try:
        import cv2
        import numpy as np
    except ImportError as exc:
        raise RuntimeError(
            "OpenCV/NumPy not installed. Run: pip install opencv-python-headless numpy"
        ) from exc

    payload = image_base64.split(",", 1)[-1]
    raw = base64.b64decode(payload)
    arr = np.frombuffer(raw, dtype=np.uint8)
    img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if img is None:
        raise ValueError("Invalid image data")
    return img


def _load_embeddings() -> dict[str, list[float]]:
    if not EMBEDDINGS_FILE.exists():
        return {}
    try:
        return json.loads(EMBEDDINGS_FILE.read_text(encoding="utf-8"))
    except Exception:
        return {}


def _save_embeddings(data: dict[str, list[float]]) -> None:
    EMBEDDINGS_FILE.write_text(json.dumps(data), encoding="utf-8")


def enroll_face(employee_id: str, image_base64: str) -> dict[str, Any]:
    """Extract 512-d ArcFace embedding and store it for the employee."""
    import numpy as np

    img = _decode_image(image_base64)
    app = _get_face_app()
    faces = app.get(img)
    if not faces:
        raise ValueError("No face detected in the captured frame.")

    # Use the largest detected face
    face = max(faces, key=lambda f: (f.bbox[2] - f.bbox[0]) * (f.bbox[3] - f.bbox[1]))
    emb = face.normed_embedding
    if emb is None:
        emb = face.embedding / np.linalg.norm(face.embedding)

    store = _load_embeddings()
    store[employee_id] = [float(x) for x in emb]
    _save_embeddings(store)
    return {"enrolled": True, "employee_id": employee_id, "dimensions": len(store[employee_id])}


def verify_face(image_base64: str, threshold: float = 0.45) -> dict[str, Any]:
    """Match a live frame against enrolled ArcFace embeddings using cosine similarity."""
    import numpy as np

    store = _load_embeddings()
    if not store:
        return {"matched": False, "employee_id": None, "confidence": 0.0, "reason": "No faces enrolled yet."}

    img = _decode_image(image_base64)
    app = _get_face_app()
    faces = app.get(img)
    if not faces:
        return {"matched": False, "employee_id": None, "confidence": 0.0, "reason": "No face detected."}

    face = max(faces, key=lambda f: (f.bbox[2] - f.bbox[0]) * (f.bbox[3] - f.bbox[1]))
    emb = face.normed_embedding
    if emb is None:
        emb = face.embedding / np.linalg.norm(face.embedding)

    best_id: str | None = None
    best_score = -1.0
    for emp_id, vec in store.items():
        score = float(np.dot(emb, np.array(vec, dtype=np.float32)))
        if score > best_score:
            best_score = score
            best_id = emp_id

    matched = best_id is not None and best_score >= threshold
    return {
        "matched": matched,
        "employee_id": best_id if matched else None,
        "confidence": round(max(0.0, best_score), 4),
        "reason": "Verified" if matched else f"Similarity {best_score:.2f} below threshold {threshold:.2f}",
    }
