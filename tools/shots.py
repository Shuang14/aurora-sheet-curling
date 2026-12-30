"""Capture 4 polished 1280x720 screenshots of Aurora Sheet: Hammer & Frost into screenshots/."""
import io
import sys
import time
import socket
import subprocess
from pathlib import Path

sys.path.insert(0, "~/.local/lib/python3.12/site-packages")
from playwright.sync_api import sync_playwright

ENTRY_DIR = Path(__file__).resolve().parent.parent
SHOTS_DIR = ENTRY_DIR / "screenshots"
PORT = 8767
MAX_BYTES = 262144  # 256 KiB cap

SHOT_SPECS = [
    ("01-cover.png", "cover"),
    ("02-delivery.png", "delivery"),
    ("03-sweeping.png", "sweeping"),
    ("04-scoring.png", "scoring"),
]


def wait_for_port(port: int, timeout: float = 8.0) -> None:
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with socket.create_connection(("127.0.0.1", port), timeout=0.3):
                return
        except OSError:
            time.sleep(0.1)
    raise RuntimeError(f"Static server did not start on port {port}")


def optimize_png_under_limit(raw_bytes: bytes, dest: Path) -> int:
    if len(raw_bytes) <= MAX_BYTES:
        dest.write_bytes(raw_bytes)
        return len(raw_bytes)

    # Lossless / near-lossless PNG size optimization with Pillow if over 256 KiB.
    from PIL import Image

    img = Image.open(io.BytesIO(raw_bytes)).convert("RGBA")

    # Try standard optimize first.
    buf = io.BytesIO()
    img.convert("RGB").save(buf, format="PNG", optimize=True, compress_level=9)
    if buf.tell() <= MAX_BYTES:
        dest.write_bytes(buf.getvalue())
        return buf.tell()

    # Quantize smoothly to 256-color adaptive palette (crisp UI + ice gradients, tiny PNG).
    for colors in (256, 224, 192, 160):
        q = img.convert("RGB").quantize(colors=colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.FLOYDSTEINBERG)
        buf = io.BytesIO()
        q.save(buf, format="PNG", optimize=True, compress_level=9)
        if buf.tell() <= MAX_BYTES:
            dest.write_bytes(buf.getvalue())
            return buf.tell()

    # Fallback: resize slightly while staying well above 480 short side (e.g., 1024x576).
    resized = img.convert("RGB").resize((1024, 576), Image.Resampling.LANCZOS)
    q = resized.quantize(colors=256, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.FLOYDSTEINBERG)
    buf = io.BytesIO()
    q.save(buf, format="PNG", optimize=True, compress_level=9)
    dest.write_bytes(buf.getvalue())
    return buf.tell()


def capture_shots() -> None:
    SHOTS_DIR.mkdir(parents=True, exist_ok=True)
    server = subprocess.Popen(
        ["node", str(ENTRY_DIR / "serve.ts"), "--port", str(PORT)],
        cwd=str(ENTRY_DIR),
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )
    try:
        wait_for_port(PORT)
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            context = browser.new_context(viewport={"width": 1280, "height": 720}, device_scale_factor=1)
            page = context.new_page()

            errors = []
            page.on("console", lambda msg: errors.append(msg.text) if msg.type == "error" else None)
            page.on("pageerror", lambda err: errors.append(str(err)))

            for filename, preset in SHOT_SPECS:
                page.goto(f"http://127.0.0.1:{PORT}/?shot={preset}", wait_until="networkidle")
                page.evaluate(f"window.__curlingDebug.setPreset({preset!r})")
                page.wait_for_timeout(120)
                # Ensure crisp single frame render without motion blur drift.
                raw = page.locator("#game").screenshot(type="png")
                dest = SHOTS_DIR / filename
                final_size = optimize_png_under_limit(raw, dest)
                assert final_size <= MAX_BYTES, f"{filename} exceeded 256 KiB: {final_size}"
                print(f"Saved {filename}: {final_size} bytes ({final_size / 1024:.1f} KiB)")

            browser.close()
            assert not errors, f"Console/page errors during screenshot capture: {errors}"
    finally:
        server.terminate()
        try:
            server.wait(timeout=3)
        except subprocess.TimeoutExpired:
            server.kill()


if __name__ == "__main__":
    capture_shots()
