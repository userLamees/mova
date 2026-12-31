"""The Gradio page: try the model on a picture or a video.

Opened by app.py on your own computer, and by gradio_colab.ipynb in Google Colab.
"""

import tempfile
from pathlib import Path

import cv2
import gradio as gr
import imageio.v2 as imageio
import numpy as np
from ultralytics import YOLO

ROOT = Path(__file__).parent
IMAGE_SIZE = 640
MAX_VIDEO_SECONDS = 60
MOVA_URL = "https://userlamees.github.io/mova/"

# Looked up by class ID, never by label text.
ACTIONS = {0: "Thumbs up, next slide", 1: "Thumbs down, previous slide"}
COLORS = {0: (63, 191, 255), 1: (232, 207, 53)}  # BGR, the same as in the app

# MOVA's look: always dark, violet and butter yellow.
THEME = gr.themes.Base(
    primary_hue=gr.themes.colors.violet, neutral_hue=gr.themes.colors.slate, radius_size="lg",
    font=[gr.themes.GoogleFont("Figtree"), "system-ui", "sans-serif"],
).set(
    body_background_fill_dark="#100d26", background_fill_primary_dark="#100d26", background_fill_secondary_dark="#1c1740",
    block_background_fill_dark="#1c1740", block_border_color_dark="#37315c", border_color_primary_dark="#37315c",
    input_background_fill_dark="#100d26", slider_color_dark="#ffbf3f",
    button_primary_background_fill_dark="#f8fafc", button_primary_background_fill_hover_dark="#ffffff",
    button_primary_text_color_dark="#100d26",
)
# Gradio follows the visitor's system colours unless the address says otherwise.
HEAD = """<script>
const address = new URL(location.href);
if (address.searchParams.get("__theme") !== "dark") {
  address.searchParams.set("__theme", "dark");
  location.replace(address);
}
</script>"""
LOGO = (ROOT / "public" / "logo.svg").read_text().replace("<svg ", '<svg width="52" height="52" ')

model = YOLO(ROOT / "model" / "best.pt")
if set(model.names) != set(ACTIONS):
    raise ValueError(f"The model has classes {model.names}, but MOVA expects the IDs {sorted(ACTIONS)}")


def squares(frame: np.ndarray) -> list[tuple[int, np.ndarray]]:
    """The same view as the live app: a wide picture is cut into left, middle and right squares.

    The model learned from upright photos, so in a wide picture the hand would be too small.
    """
    height, width = frame.shape[:2]
    if width <= height * 1.2:
        return [(0, frame)]
    return [(left, frame[:, left : left + height]) for left in (0, (width - height) // 2, width - height)]


def find_gesture(frame: np.ndarray, confidence: float):
    """The most certain gesture in a BGR picture, as (class ID, confidence, corners), or None."""
    parts = squares(frame)
    results = model.predict([part for _, part in parts], imgsz=IMAGE_SIZE, conf=confidence, verbose=False)
    best = None
    for (left, _), result in zip(parts, results):
        for class_id, score, corners in zip(result.obb.cls, result.obb.conf, result.obb.xyxyxyxy):
            if best is None or float(score) > best[1]:
                best = (int(class_id), float(score), corners.cpu().numpy() + [left, 0])
    return best


def draw(frame: np.ndarray, found) -> np.ndarray:
    """Returns an RGB copy with the tilted box."""
    picture = frame.copy()
    if found:
        class_id, _, corners = found
        thickness = max(2, frame.shape[1] // 250)
        cv2.polylines(picture, [corners.round().astype(np.int32)], True, COLORS[class_id], thickness, cv2.LINE_AA)
    return cv2.cvtColor(picture, cv2.COLOR_BGR2RGB)


def test_image(image: np.ndarray | None, confidence: float):
    if image is None:
        raise gr.Error("Add a picture first.")
    frame = cv2.cvtColor(image, cv2.COLOR_RGB2BGR)
    found = find_gesture(frame, confidence)
    return draw(frame, found), f"### {ACTIONS[found[0]]} ({found[1]:.0%})" if found else "### No gesture found"


def test_video(path: str | None, confidence: float, progress=gr.Progress()):
    if path is None:
        raise gr.Error("Add a video first.")
    video = cv2.VideoCapture(path)
    fps = video.get(cv2.CAP_PROP_FPS) or 25
    total = int(video.get(cv2.CAP_PROP_FRAME_COUNT))
    limit = int(fps * MAX_VIDEO_SECONDS)

    output = Path(tempfile.mkdtemp()) / "mova-result.mp4"
    frames, seen = 0, dict.fromkeys(ACTIONS, 0)
    # H.264, because browsers don't play the format OpenCV writes.
    with imageio.get_writer(output, fps=fps, codec="libx264", macro_block_size=2) as writer:
        while frames < limit:
            ok, frame = video.read()
            if not ok:
                break
            found = find_gesture(frame, confidence)
            if found:
                seen[found[0]] += 1
            writer.append_data(draw(frame, found))
            frames += 1
            progress(min(frames / max(min(total, limit), 1), 1), desc=f"Frame {frames}")
    video.release()
    if frames == 0:
        raise gr.Error("This video didn't open. Try an MP4 file.")
    return str(output), [[ACTIONS[class_id], f"{count} of {frames} frames"] for class_id, count in seen.items()]


with gr.Blocks(title="MOVA | Model test") as test_page:
    gr.HTML(
        f'<div style="display:flex;align-items:center;gap:14px">{LOGO}'
        '<div><h1 style="margin:0;font-size:1.9rem;font-weight:800">MOVA model test</h1>'
        f'Upload a picture or a video to see what the model finds. <a href="{MOVA_URL}" target="_blank">Open MOVA</a></div></div>'
    )
    confidence = gr.Slider(0.1, 0.9, value=0.5, step=0.05, label="Confidence", info="Lower finds more hands, but makes more mistakes")
    with gr.Tab("Image"):
        with gr.Row():
            image_in = gr.Image(label="Your picture", sources=["upload", "webcam", "clipboard"])
            image_out = gr.Image(label="Result", interactive=False)
        image_text = gr.Markdown()
        gr.Button("Find gestures", variant="primary").click(
            test_image, [image_in, confidence], [image_out, image_text], api_name="image"
        )
    with gr.Tab("Video"):
        with gr.Row():
            video_in = gr.Video(label=f"Your video (first {MAX_VIDEO_SECONDS} seconds)", sources=["upload", "webcam"])
            video_out = gr.Video(label="Result", interactive=False)
        video_table = gr.Dataframe(headers=["Gesture", "Seen in"], label="Found", interactive=False)
        gr.Button("Find gestures", variant="primary").click(
            test_video, [video_in, confidence], [video_out, video_table], api_name="video"
        )
