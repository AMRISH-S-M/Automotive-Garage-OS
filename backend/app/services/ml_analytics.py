"""Classical ML (scikit-learn) and Gemini API analytics service."""
from __future__ import annotations

import json
import os
from typing import Any


def predict_inventory_needs(parts: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Predict reorder quantities using RandomForestRegressor (scikit-learn)."""
    if not parts:
        return []

    try:
        import numpy as np
        from sklearn.ensemble import RandomForestRegressor

        # Synthetic baseline training data: [stock, reserved, min_stock] -> recommended_reorder
        X_train = np.array([
            [0, 2, 5], [1, 3, 5], [2, 1, 6], [5, 0, 5], [10, 1, 4],
            [0, 5, 8], [3, 4, 8], [8, 2, 8], [15, 0, 5], [20, 2, 6],
        ], dtype=float)
        y_train = np.array([10, 10, 8, 2, 0, 16, 12, 4, 0, 0], dtype=float)

        model = RandomForestRegressor(n_estimators=25, random_state=42)
        model.fit(X_train, y_train)

        X_pred = np.array([
            [float(p.get("stock", 0)), float(p.get("reserved", 0)), float(p.get("min_stock", 5))]
            for p in parts
        ])
        preds = model.predict(X_pred)
    except Exception:
        preds = [max(0, int(p.get("min_stock", 5)) * 2 - int(p.get("stock", 0))) for p in parts]

    results: list[dict[str, Any]] = []
    for p, qty in zip(parts, preds):
        reorder_qty = max(0, int(round(float(qty))))
        if reorder_qty > 0 or int(p.get("stock", 0)) <= int(p.get("min_stock", 5)):
            results.append({
                "id": p.get("id"),
                "name": p.get("name"),
                "branch_id": p.get("branch_id"),
                "current_stock": p.get("stock", 0),
                "min_stock": p.get("min_stock", 5),
                "recommended_reorder": max(reorder_qty, 1),
                "model": "RandomForestRegressor",
            })
    return sorted(results, key=lambda x: x["recommended_reorder"], reverse=True)


def ask_gemini_copilot(question: str, context: dict[str, Any]) -> dict[str, Any]:
    """Answer operational questions using Gemini API, with rule-based fallback."""
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if api_key:
        try:
            from google import genai

            client = genai.Client(api_key=api_key)
            prompt = (
                "You are the Automotive Garage OS Business Decision Copilot. "
                "Answer concisely using only the provided live garage metrics.\n\n"
                f"Metrics: {json.dumps(context, default=str)}\n\n"
                f"Question: {question}"
            )
            response = client.models.generate_content(
                model="gemini-3.5-flash-lite",
                contents=prompt,
            )
            return {
                "answer": response.text or "No response generated.",
                "engine": "gemini-3.5-flash-lite",
            }
        except Exception as exc:
            return {
                "answer": f"Gemini API fallback (error: {exc}). Summary: {context}",
                "engine": "rule-based-fallback",
            }

    return {
        "answer": (
            f"Rule-based summary (set GEMINI_API_KEY in backend/.env for AI reasoning): "
            f"{context.get('active_jobs', 0)} active jobs, "
            f"{context.get('low_stock_count', 0)} low-stock items."
        ),
        "engine": "rule-based-fallback",
    }


def predict_bay_duration(jobs: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Predict repair duration (minutes) using RandomForestRegressor (scikit-learn)."""
    if not jobs:
        return []
    try:
        import numpy as np
        from sklearn.ensemble import RandomForestRegressor

        # Features: [base_duration, priority_high (0/1), parts_missing (0/1)] -> predicted_minutes
        X_train = np.array([
            [60, 0, 0], [60, 1, 0], [90, 0, 0], [90, 1, 1],
            [120, 0, 0], [120, 1, 1], [180, 0, 0], [180, 1, 1],
        ], dtype=float)
        y_train = np.array([60, 55, 95, 130, 125, 175, 185, 240], dtype=float)

        model = RandomForestRegressor(n_estimators=20, random_state=42)
        model.fit(X_train, y_train)

        X_pred = np.array([
            [float(j.get("duration", 60)), 1.0 if j.get("priority") == "High" else 0.0, float(j.get("parts_missing", 0))]
            for j in jobs
        ])
        preds = model.predict(X_pred)
    except Exception:
        preds = [float(j.get("duration", 60)) for j in jobs]

    return [
        {
            "job_id": j.get("id"),
            "predicted_minutes": max(15, int(round(float(pred)))),
            "model": "RandomForestRegressor",
        }
        for j, pred in zip(jobs, preds)
    ]


def analyze_control_tower_with_gemini(summary_metrics: dict[str, Any]) -> dict[str, Any]:
    """Generate prioritized Control Tower bottleneck analysis using Gemini API."""
    return ask_gemini_copilot(
        "Analyze these workshop Control Tower metrics and give the top 2 bottleneck actions.",
        summary_metrics,
    )


def generate_retention_message_with_gemini(customer_name: str, segment: str, offer: str) -> dict[str, Any]:
    """Draft a personalized customer retention message using Gemini API."""
    return ask_gemini_copilot(
        f"Draft a short, friendly 2-sentence SMS/WhatsApp message for {customer_name} (segment: {segment}) offering: {offer}.",
        {"customer_name": customer_name, "segment": segment, "offer": offer},
    )
