# MOVA

**[Open MOVA](https://userlamees.github.io/mova/)** or **[try the model with Gradio](https://colab.research.google.com/github/userLamees/mova/blob/main/gradio_colab.ipynb)**

**Present Freely.** Present your slides in the browser and change them with your hand.

| Gesture | Action |
|---|---|
| 👍 Thumbs up | Next slide |
| 👎 Thumbs down | Previous slide |

Hold the gesture for about half a second. Lower your hand before the next one.

## Run it

```bash
pip install -r requirements.txt
python app.py
```

| Page | What it does |
|---|---|
| http://localhost:7860 | MOVA: add a PDF, check your camera, present |
| http://localhost:7860/test | Gradio: try the model on a picture or a video |

## Publish it

- **MOVA on GitHub Pages:** push to the `main` branch, open Settings, then Pages, and set Source to **GitHub Actions**. The link appears in the Actions tab.
- **Gradio with a public link:** open [gradio_colab.ipynb](https://colab.research.google.com/github/userLamees/mova/blob/main/gradio_colab.ipynb) in Colab and choose Runtime, then Run all. The link works while the notebook is running.

Slides and camera pictures stay in the browser. Only pictures and videos added to the Gradio page go to the computer that runs it.

## Keys

| Action | Key |
|---|---|
| Next slide | Right arrow, Space |
| Previous slide | Left arrow |
| Hand control on or off | G |
| Show or hide camera | C |
| Camera beside the slide | S |
| Full screen | F |
| End presentation | Esc |

## How hand control works

1. The camera picture is cut into a square: left, middle or right. The model learned from upright photos, so in a wide picture the hand would be too small.
2. YOLOv8n-OBB looks for a thumbs up or down, on the graphics chip if the browser allows it, otherwise on the processor. Add `?cpu` to the address to force the processor.
3. `src/gestures.ts` changes the slide only when the gesture is held, and only once until the hand is lowered.

All the timings and the confidence are in `DETECTION` in `src/config.ts`.

## The model

Trained on 60 images from [HaGRID](https://github.com/ai-forever/hagrid), each of a different person.

| | Precision | Recall | mAP50 | mAP50-95 |
|---|---|---|---|---|
| Validation (10 images) | 0.945 | 0.992 | 1.000 | 0.751 |
| Test (10 images) | 0.870 | 0.500 | 0.615 | 0.434 |

It misses more hands on new people than the validation scores suggest. To use a new model, replace `model/best.pt` and run `python tools/export_model.py`, then `npm run build`.

## Change the interface

Needs Node 20 or newer.

```bash
npm install
npm run dev             # live preview
npm run build           # updates dist, which app.py serves
npm run build:offline   # one file that opens with a double-click, without internet
```

| File | What it does |
|---|---|
| `app.py` | Runs MOVA and the Gradio page on your computer |
| `model_test.py` | The Gradio page |
| `gradio_colab.ipynb` | Runs the Gradio page in Colab with a public link |
| `src/config.ts` | Gesture IDs, confidence and timings |
| `src/detector.ts`, `src/detector.worker.ts` | Run the model on the camera |
| `src/gestures.ts` | Decides when a gesture counts |
| `src/overlay.ts` | Draws the box on the camera |
| `src/upload.ts`, `src/camera.ts`, `src/stage.ts` | One file for each step |
| `src/slides.ts` | Opens and draws the PDF |
| `src/clay.ts`, `src/scene.ts` | The 3D scene on the first page |
| `tools/` | Scripts that made the model file, the 3D hand and the pictures |
