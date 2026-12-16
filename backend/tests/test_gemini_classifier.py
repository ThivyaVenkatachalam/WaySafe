import base64
import json
import os
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from gemini_classifier import GeminiClassificationError, classify_road_hazard


class FakeResponse:
    def __init__(self, value):
        self.body = json.dumps(value).encode("utf-8")

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc_value, traceback):
        return False

    def read(self):
        return self.body


class GeminiClassifierTests(unittest.TestCase):
    @patch("gemini_classifier.urllib.request.urlopen")
    def test_sends_image_without_storage_and_parses_suggestion(self, urlopen):
        urlopen.return_value = FakeResponse({
            "status": "completed",
            "steps": [{
                "type": "model_output",
                "content": [{"type": "text", "text": '{"suggestion":"pothole"}'}],
            }],
        })

        result = classify_road_hazard(b"photo bytes", "image/jpeg", "secret", "test-model")

        self.assertEqual(result, "pothole")
        request = urlopen.call_args.args[0]
        body = json.loads(request.data)
        self.assertFalse(body["store"])
        self.assertEqual(body["model"], "test-model")
        self.assertEqual(body["input"][1]["data"], base64.b64encode(b"photo bytes").decode("ascii"))
        self.assertNotIn("filename", body["input"][1])
        self.assertIn("x-goog-api-key", {key.lower() for key, _ in request.header_items()})

    @patch("gemini_classifier.urllib.request.urlopen")
    def test_uncertain_image_has_no_category_suggestion(self, urlopen):
        urlopen.return_value = FakeResponse({
            "status": "completed",
            "output_text": '{"suggestion":"uncertain"}',
        })
        self.assertIsNone(classify_road_hazard(b"photo", "image/png", "secret", "test-model"))

    @patch("gemini_classifier.urllib.request.urlopen")
    def test_rejects_category_outside_the_app_taxonomy(self, urlopen):
        urlopen.return_value = FakeResponse({
            "status": "completed",
            "output_text": '{"suggestion":"invented hazard"}',
        })
        with self.assertRaises(GeminiClassificationError):
            classify_road_hazard(b"photo", "image/png", "secret", "test-model")


if __name__ == "__main__":
    unittest.main()
