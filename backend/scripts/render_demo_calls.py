"""Render the fixed, fictional call script once. Never receives user media or text."""
import base64
import json
import os
from pathlib import Path

import httpx
from dotenv import dotenv_values

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "frontend/public/demo-calls"
MANIFEST = ROOT / "frontend/src/demo/dialogue.json"
LINES = {
    "sunday": "रविवारी सगळे येणार का? किती दिवस झाले आपल्याला भेटून!",
    "rain": "इथे आत्ताच पाऊस सुरू झाला. मातीचा काय सुंदर वास येतोय!",
    "boats": "लहानपणी आपण अंगणात कागदाच्या होड्या सोडायचो, आठवतंय का?",
    "photo": "त्या दिवसाचा एक जुना फोटो सापडला. तुला पाठवू का?",
    "tea": "रविवारी गरमागरम पोहे करू या. तू चहा बनवशील का?",
    "goodbye": "मग ठरलं! रविवारी सकाळी भेटूया. स्वतःची काळजी घे.",
}
VOICES = {"ritu": 0.94, "shubh": 1.0}


def render():
    key = os.getenv("SARVAM_KEY") or dotenv_values(ROOT / "backend/.env.production").get("SARVAM_KEY")
    if not key:
        raise SystemExit("Set SARVAM_KEY privately before rendering.")
    OUT.mkdir(exist_ok=True)
    saved = json.loads(MANIFEST.read_text(encoding="utf-8")) if MANIFEST.exists() else {}
    with httpx.Client(base_url="https://api.sarvam.ai", timeout=30,
                      headers={"api-subscription-key": key}) as client:
        for slug, original in LINES.items():
            if slug in saved and saved[slug]["mr"] != original:
                raise SystemExit("Give each changed line a new slug.")
            if slug not in saved:
                response = client.post("/translate", json={
                    "model": "sarvam-translate:v1", "input": original,
                    "source_language_code": "mr-IN", "target_language_code": "en-IN",
                })
                response.raise_for_status()
                saved[slug] = {"mr": original, "en": response.json()["translated_text"].strip()}
                MANIFEST.write_text(json.dumps(saved, ensure_ascii=False, indent=2)+"\n", encoding="utf-8")
            print(slug, saved[slug]["en"].encode("ascii","replace").decode(), flush=True)
            for speaker, pace in VOICES.items():
                for lang, line in saved[slug].items():
                    path = OUT / f"{slug}-{speaker}-{lang}.mp3"
                    if path.exists():
                        continue
                    response = client.post("/text-to-speech", json={
                        "text": line, "language_code": lang+"-IN", "model": "bulbul:v3",
                        "speaker": speaker, "pace": pace, "output_audio_codec": "mp3",
                    })
                    response.raise_for_status()
                    audio = base64.b64decode(response.json()["audios"][0], validate=True)
                    if len(audio)<1000 or not (audio.startswith(b"ID3") or audio[0] == 255):
                        raise ValueError("Expected MP3 audio")
                    path.write_bytes(audio)


if __name__ == "__main__":
    render()
