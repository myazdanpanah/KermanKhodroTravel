"""TTS Adapter — Piper local/offline Persian voice (no text leaves this machine)."""

from __future__ import annotations

import wave
from pathlib import Path

from ..config import Config


class PiperProvider:
    name = "piper"
    offline = True

    def __init__(self, cfg: Config):
        self.cfg = cfg
        tts = cfg.voice["tts"]
        self.model_path = cfg.path(tts["model_path"])
        self.config_path = cfg.path(tts["config_path"])
        self.length_scale = float(tts.get("length_scale", 1.0))
        self.sentence_silence = float(tts.get("sentence_silence", 0.35))
        self._voice = None

    def available(self) -> bool:
        return self.model_path.is_file() and self.config_path.is_file()

    def _load(self):
        if self._voice is None:
            from piper import PiperVoice

            self._voice = PiperVoice.load(self.model_path, config_path=self.config_path)
        return self._voice

    def synthesize(self, text: str, out_wav: Path) -> float:
        """Synthesize text to a WAV file, return duration in seconds."""
        from piper import SynthesisConfig

        out_wav.parent.mkdir(parents=True, exist_ok=True)
        voice = self._load()
        syn = SynthesisConfig(length_scale=self.length_scale, sentence_silence=self.sentence_silence)
        with wave.open(str(out_wav), "wb") as wf:
            voice.synthesize_wav(text, wf, syn_config=syn)
        with wave.open(str(out_wav), "rb") as wf:
            return wf.getnframes() / float(wf.getframerate())


def get_provider(cfg: Config) -> PiperProvider:
    provider = cfg.voice["tts"]["provider"]
    if provider != "piper":
        raise RuntimeError(f"Unsupported TTS provider: {provider} (only local 'piper' is configured)")
    return PiperProvider(cfg)
