"""
Validation and normalization of AI-generated advice.

The AI response is never trusted blindly:
  - the payload must be valid JSON (markdown fences are tolerated),
  - `summary` and `overall_status` are strictly required,
  - list items with invalid text or unknown severity/priority are dropped,
  - string lengths are capped.

If strict validation fails, AIResponseValidationError is raised and the
caller serves rule-based fallback advice instead.
"""

import json

ALLOWED_SEVERITIES = ("info", "warning", "danger")
ALLOWED_PRIORITIES = ("low", "medium", "high")
ALLOWED_STATUSES = ("on_track", "warning", "danger", "info")

MAX_SUMMARY_LENGTH = 600
MAX_TITLE_LENGTH = 150
MAX_MESSAGE_LENGTH = 600
MAX_CATEGORY_LENGTH = 100

MAX_INSIGHTS = 8
MAX_RECOMMENDATIONS = 8
MAX_BUDGET_ADVICE = 8


class AIResponseValidationError(Exception):
    """Raised when an AI response cannot be parsed or validated."""


def parse_ai_json(raw):
    """Parse the raw provider output into a Python object."""
    if isinstance(raw, dict):
        return raw
    if not isinstance(raw, str) or not raw.strip():
        raise AIResponseValidationError("AI response is empty.")

    text = raw.strip()
    start = text.find("{")
    end = text.rfind("}")
    if start == -1 or end == -1 or end <= start:
        raise AIResponseValidationError("AI response does not contain a JSON object.")

    try:
        parsed = json.loads(text[start:end + 1])
    except json.JSONDecodeError as exc:
        raise AIResponseValidationError("AI response is not valid JSON.") from exc

    if not isinstance(parsed, dict):
        raise AIResponseValidationError("AI response must be a JSON object.")
    return parsed


def _required_text(value, field, max_length):
    if not isinstance(value, str):
        raise AIResponseValidationError(f"'{field}' must be a string.")
    value = value.strip()
    if not value:
        raise AIResponseValidationError(f"'{field}' must not be empty.")
    return value[:max_length]


def _optional_text(value, max_length):
    if not isinstance(value, str):
        return ""
    return value.strip()[:max_length]


def _choice(value, allowed, default):
    if not isinstance(value, str):
        return default
    normalized = value.strip().lower()
    return normalized if normalized in allowed else default


def _clean_items(data, key, text_fields, choice_field, allowed_choices, limit):
    """
    Extract validated items from data[key]. Items missing required text or
    using an unknown severity/priority value are silently dropped.
    """
    raw_items = data.get(key)
    if raw_items is None:
        return []
    if not isinstance(raw_items, list):
        raise AIResponseValidationError(f"'{key}' must be a list.")

    cleaned = []
    for item in raw_items[:limit * 2]:
        if len(cleaned) >= limit:
            break
        if not isinstance(item, dict):
            continue
        fields = {}
        for name, max_length in text_fields.items():
            text = _optional_text(item.get(name), max_length)
            if not text:
                fields = None
                break
            fields[name] = text
        if fields is None:
            continue
        fields[choice_field] = _choice(item.get(choice_field), allowed_choices, None)
        if fields[choice_field] is None:
            continue
        cleaned.append(fields)
    return cleaned


def validate_ai_advice(data):
    """Validate and normalize a parsed AI advice object. Raises on hard failures."""
    if not isinstance(data, dict):
        raise AIResponseValidationError("AI advice must be an object.")

    summary = _required_text(data.get("summary"), "summary", MAX_SUMMARY_LENGTH)

    status_raw = data.get("overall_status")
    if not isinstance(status_raw, str) or status_raw.strip().lower() not in ALLOWED_STATUSES:
        raise AIResponseValidationError("'overall_status' has an invalid value.")

    insights = _clean_items(
        data, "insights",
        {"title": MAX_TITLE_LENGTH, "message": MAX_MESSAGE_LENGTH},
        "severity", ALLOWED_SEVERITIES, MAX_INSIGHTS,
    )
    recommendations = _clean_items(
        data, "recommendations",
        {"title": MAX_TITLE_LENGTH, "message": MAX_MESSAGE_LENGTH},
        "priority", ALLOWED_PRIORITIES, MAX_RECOMMENDATIONS,
    )
    budget_advice = _clean_items(
        data, "budget_advice",
        {"category": MAX_CATEGORY_LENGTH, "message": MAX_MESSAGE_LENGTH},
        "priority", ALLOWED_PRIORITIES, MAX_BUDGET_ADVICE,
    )

    return {
        "summary": summary,
        "overall_status": status_raw.strip().lower(),
        "insights": insights,
        "recommendations": recommendations,
        "budget_advice": budget_advice,
    }
