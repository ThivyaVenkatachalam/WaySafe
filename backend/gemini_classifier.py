import base64
import json
import urllib.error
import urllib.request

import config


API_URL = "https://generativelanguage.googleapis.com/v1beta/interactions"
UNCERTAIN = "uncertain"


class GeminiClassificationError(Exception):
    pass


def _output_text(response):
    if not isinstance(response, dict):
        raise GeminiClassificationError("Gemini returned an invalid response")
    interaction = response.get("interaction", response)
    if not isinstance(interaction, dict):
        raise GeminiClassificationError("Gemini returned an invalid interaction")
    if interaction.get("status") not in (None, "completed"):
        raise GeminiClassificationError("Gemini did not complete the classification")

    output_text = interaction.get("output_text")
    if isinstance(output_text, str):
        return output_text

    texts = []
    for step in interaction.get("steps", []):
        if not isinstance(step, dict) or step.get("type") not in ("model_output", "output_text"):
            continue
        if isinstance(step.get("text"), str):
            texts.append(step["text"])
        content = step.get("content", [])
        if isinstance(content, str):
            texts.append(content)
        elif isinstance(content, list):
            texts.extend(
                part["text"]
                for part in content
                if isinstance(part, dict) and part.get("type") == "text"
                and isinstance(part.get("text"), str)
            )

    if not texts:
        raise GeminiClassificationError("Gemini returned no classification text")
    return "\n".join(texts)


def classify_road_hazard(image_bytes, mime_type, api_key, model):
    categories = list(config.CATS)
    prompt = (
        "Classify a road-safety hazard clearly visible in this image. "
        "Choose exactly one allowed category. Use 'uncertain' if the image "
        "does not clearly show a hazard or cannot be classified. Do not infer "
        "a hazard from missing context, and do not assess overall route safety. "
        "Return only the requested JSON."
    )
    schema = {
        "type": "object",
        "properties": {
            "suggestion": {
                "type": "string",
                "enum": categories + [UNCERTAIN],
            }
        },
        "required": ["suggestion"],
        "additionalProperties": False,
    }
    request_body = {
        "model": model,
        "input": [
            {"type": "text", "text": prompt},
            {
                "type": "image",
                "data": base64.b64encode(image_bytes).decode("ascii"),
                "mime_type": mime_type,
            },
        ],
        "response_format": {
            "type": "text",
            "mime_type": "application/json",
            "schema": schema,
        },
        "generation_config": {"max_output_tokens": 64},
        "store": False,
    }
    request = urllib.request.Request(
        API_URL,
        data=json.dumps(request_body).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "x-goog-api-key": api_key,
            "Api-Revision": "2026-05-20",
        },
        method="POST",
    )

    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            response_body = json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as error:
        raise GeminiClassificationError(
            "Gemini returned HTTP {}".format(error.code)
        ) from error
    except (urllib.error.URLError, TimeoutError, UnicodeDecodeError, json.JSONDecodeError) as error:
        raise GeminiClassificationError("Gemini request failed") from error

    try:
        result = json.loads(_output_text(response_body))
    except (json.JSONDecodeError, TypeError) as error:
        raise GeminiClassificationError("Gemini returned invalid classification JSON") from error

    suggestion = result.get("suggestion") if isinstance(result, dict) else None
    if suggestion == UNCERTAIN:
        return None
    if suggestion not in config.CATS:
        raise GeminiClassificationError("Gemini returned an unsupported category")
    return suggestion
