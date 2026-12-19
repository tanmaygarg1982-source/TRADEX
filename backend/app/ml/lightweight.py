"""CPU inference for the exported Keras LSTM and numerical XGBoost trees."""
import json
from pathlib import Path

import numpy as np


class LightweightModel:
    def __init__(self, folder: Path):
        with np.load(folder / "inference.npz", allow_pickle=False) as archive:
            self.weights = {name: archive[name] for name in archive.files}
        learner = json.loads((folder / "direction.json").read_text(encoding="utf-8"))["learner"]
        if learner["objective"]["name"] != "binary:logistic":
            raise ValueError("Unsupported classifier objective.")
        base = learner["learner_model_param"]["base_score"]
        base = float(json.loads(base)[0] if base.startswith("[") else base)
        self.margin = np.log(base / (1 - base))
        self.trees = learner["gradient_booster"]["model"]["trees"]

    def predict(self, sequence: np.ndarray) -> tuple[float, float]:
        w = self.weights
        h = np.zeros(w["recurrent"].shape[0], dtype=np.float32)
        c = np.zeros_like(h)
        for x in sequence:
            gates = x @ w["kernel"] + h @ w["recurrent"] + w["bias"]
            i, f, candidate, o = np.split(gates, 4)
            sigmoid = lambda value: 1 / (1 + np.exp(-np.clip(value, -80, 80)))
            c = sigmoid(f) * c + sigmoid(i) * np.tanh(candidate)
            h = sigmoid(o) * np.tanh(c)
        hidden = np.maximum(h @ w["dense"] + w["dense_bias"], 0)
        value = float((hidden @ w["output"] + w["output_bias"])[0])
        row = sequence[-1]
        margin = self.margin
        for tree in self.trees:
            node = 0
            while tree["left_children"][node] != -1:
                feature = row[tree["split_indices"][node]]
                left = tree["default_left"][node] if np.isnan(feature) else feature < tree["split_conditions"][node]
                node = tree["left_children"][node] if left else tree["right_children"][node]
            margin += tree["split_conditions"][node]
        probability = 1 / (1 + np.exp(-np.clip(margin, -80, 80)))
        return value, float(probability)
