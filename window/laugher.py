"""Says a sentence with a laugh inside in one breath, in azelma's voice: Chatterbox Turbo behind a small local server.

main.py starts it with the Python that has Chatterbox and its own process id, and it ends with main.py or after five minutes without work.
laughs/azelma.pt is her voice as Chatterbox hears it in a recording of azelma.
"""
import ctypes
import io
import json
import os
import sys
import threading
import time
import wave
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

PORT = 8768
IDLE = 5 * 60  # it holds 9 GB
LEVEL = 0.087  # how loud azelma's own speech is
LAUGHS = {False: " [chuckle] ", True: "! [laugh] [laugh] [laugh] "}

used = time.monotonic()
busy = threading.Lock()
say = None


def load():
    os.environ["HF_HUB_OFFLINE"] = "1"  # never a download: without the model she keeps her recorded laughs
    import numpy as np
    import torch
    from chatterbox.tts_turbo import ChatterboxTurboTTS, Conditionals
    from huggingface_hub import snapshot_download

    torch.backends.cudnn.enabled = False  # its kernels take minutes to build on AMD
    files = snapshot_download("ResembleAI/chatterbox-turbo", local_files_only=True,
                              allow_patterns=["*.safetensors", "*.json", "*.txt", "*.pt", "*.model"],
                              ignore_patterns=["s3gen.safetensors"])  # the files it uses: others may be missing
    model = ChatterboxTurboTTS.from_local(files, "cuda")
    model.conds = Conditionals.load(os.path.join(os.path.dirname(os.path.abspath(__file__)), "laughs", "azelma.pt")).to("cuda")
    # Half precision is six times as fast here.
    model.t3.half()
    model.conds.t3.to(dtype=torch.float16)

    def say(before, big, after):
        """(WAV bytes, the second at which she laughs)"""
        text = before.rstrip(" ,;:.!?…") + LAUGHS[big] + after
        with torch.inference_mode(), torch.autocast("cuda", torch.float16):
            sound = model.generate(text).squeeze().float().cpu().numpy()
        if not 0.5 < len(sound) / model.sr < 4 + len(before + after) / 9:
            raise ValueError("lost her words")
        step = model.sr // 20
        levels = np.sqrt((sound[:len(sound) // step * step].reshape(-1, step) ** 2).mean(1))
        level = np.sqrt((levels[levels > levels.max() / 10] ** 2).mean())
        sound = sound * min(LEVEL / level, 0.95 / abs(sound).max())
        out = io.BytesIO()
        with wave.open(out, "wb") as final:
            final.setnchannels(1)
            final.setsampwidth(2)
            final.setframerate(model.sr)
            final.writeframes((sound * 32767).astype("<i2").tobytes())
        return out.getvalue(), min(0.055 * len(before), 0.8 * len(sound) / model.sr)

    say("It broke again", True, "but I fixed it.")  # the first one takes longer
    return say


class Handler(BaseHTTPRequestHandler):
    def answer(self, code, body=b"", **headers):
        self.send_response(code)
        for name, value in {**headers, "Content-Length": len(body)}.items():
            self.send_header(name.replace("_", "-"), str(value))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        global used
        used = time.monotonic()
        self.answer(200 if say else 503)

    def do_POST(self):
        global used
        # A web page cannot send this type without asking first, and is never told yes.
        if self.headers.get("Content-Type") != "application/json" or not say:
            return self.answer(403 if say else 503)
        try:
            asked = json.loads(self.rfile.read(min(int(self.headers["Content-Length"]), 10000)))
            with busy:
                sound, at = say(str(asked["before"]), bool(asked["big"]), str(asked["after"]))
            self.answer(200, sound, Laughs_At=at)
        except Exception as err:
            self.answer(500, str(err).encode())
        used = time.monotonic()

    def log_message(self, *_):
        pass


def end_with_parent():
    kernel = ctypes.WinDLL("kernel32")
    kernel.OpenProcess.restype = ctypes.c_void_p
    parent = kernel.OpenProcess(0x00100000, False, int(sys.argv[1]))  # SYNCHRONIZE
    if parent:
        kernel.WaitForSingleObject(ctypes.c_void_p(parent), 0xFFFFFFFF)
    os._exit(0)


def end_when_idle():
    while time.monotonic() < used + IDLE:
        time.sleep(30)
    os._exit(0)


if __name__ == "__main__":
    server = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    for work in (server.serve_forever, end_with_parent):
        threading.Thread(target=work, daemon=True).start()
    say = load()
    used = time.monotonic()
    end_when_idle()
