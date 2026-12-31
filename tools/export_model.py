"""Turns model/best.pt into src/assets/mova.onnx, the version that runs in the browser.

Run it again whenever the model changes:
    pip install ultralytics onnx onnxslim onnxruntime
    python tools/export_model.py
"""

from pathlib import Path

import numpy as np
import onnx
import onnxruntime as ort
from onnx import TensorProto, helper, numpy_helper
from ultralytics import YOLO

ROOT = Path(__file__).parent.parent
OUTPUT = ROOT / "src" / "assets" / "mova.onnx"

model = YOLO(ROOT / "model" / "best.pt")
assert model.names == {0: "thumbs_up", 1: "thumbs_down"}, f"Unexpected classes: {model.names}"
full = Path(model.export(format="onnx", imgsz=640, opset=17, simplify=True))

# Store the weights with half the digits. The download is half the size and the results are the same.
network = onnx.load(full)
graph, casts = network.graph, []
for weight in list(graph.initializer):
    if weight.data_type == TensorProto.FLOAT and np.prod(weight.dims) > 256:
        half = numpy_helper.to_array(weight).astype(np.float16)
        graph.initializer.remove(weight)
        graph.initializer.append(numpy_helper.from_array(half, f"{weight.name}_half"))
        casts.append(helper.make_node("Cast", [f"{weight.name}_half"], [weight.name], to=TensorProto.FLOAT))
nodes = casts + list(graph.node)
del graph.node[:]
graph.node.extend(nodes)
onnx.save(network, OUTPUT)

picture = np.random.rand(1, 3, 640, 640).astype(np.float32)
before, after = (ort.InferenceSession(path).run(None, {"images": picture})[0] for path in (full, OUTPUT))
assert np.abs(before - after)[:, 4:6].max() < 1e-3, "The smaller model gives different results"
full.unlink()
print("Saved", OUTPUT)
