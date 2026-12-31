"""Renders the clay pictures into src/assets. Run `npm run dev` first.

Needs:  pip install playwright pillow
"""

import base64
import io
import sys
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright

OUT = Path(__file__).parent.parent / "src" / "assets"
URL = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:5173"

with sync_playwright() as p:
    browser = p.chromium.launch(channel="chrome", args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
    page = browser.new_page()
    page.goto(f"{URL}/tools/stills.html")
    page.wait_for_function("() => Boolean(window.still)")
    for name in ["hand-up", "hand-down", "file", "webcam"]:
        png = base64.b64decode(page.evaluate("name => still(name)", name).split(",")[1])
        image = Image.open(io.BytesIO(png)).resize((720, 720), Image.LANCZOS)
        image.save(OUT / f"{name}.webp", quality=86, method=6)
        print(name, (OUT / f"{name}.webp").stat().st_size // 1024, "KB")
    browser.close()
