"""Runs MOVA on your own computer: the presentation app at /, the Gradio page at /test."""

import os
from pathlib import Path

import gradio as gr
import uvicorn
from fastapi import FastAPI
from fastapi.responses import RedirectResponse
from fastapi.staticfiles import StaticFiles

from model_test import HEAD, THEME, test_page

app = FastAPI(title="MOVA")
app.get("/test", include_in_schema=False)(lambda: RedirectResponse("/test/"))
app = gr.mount_gradio_app(app, test_page, path="/test", theme=THEME, head=HEAD)
# Last, so that it doesn't catch /test.
app.mount("/", StaticFiles(directory=Path(__file__).parent / "dist", html=True), name="mova")

if __name__ == "__main__":
    uvicorn.run(app, host="127.0.0.1", port=int(os.getenv("PORT", "7860")))
