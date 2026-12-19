"""Summarize the held-out results stored with the bundled models."""
from pathlib import Path
import json

root = Path(__file__).resolve().parents[1]
models = root / "backend" / "app" / "ml" / "artifacts"
rows = []
for path in sorted(models.glob("*/metadata.json")):
    data = json.loads(path.read_text(encoding="utf-8"))
    m = data["metrics"]
    rows.append((data["symbol"], data["source"], m["mae"], m["naive_mae"], m["rmse"], m["directional_accuracy"]))

lines = ["# Bundled model report", "",
         "Metrics are from each model's chronological held-out test interval. Price errors are in rupees. "
         "A lower MAE is better. These results do not establish future performance.", "",
         "| Symbol | Source | MAE | Naive MAE | RMSE | Direction accuracy |",
         "|---|---|---:|---:|---:|---:|"]
for symbol, source, mae, baseline, rmse, accuracy in rows:
    lines.append(f"| {symbol} | {source} | {mae:.2f} | {baseline:.2f} | {rmse:.2f} | {accuracy:.1%} |")
lines.extend(["", "The separate demo reference model is trained on synthetic observations. "
              "Corporate actions and provider revisions can affect historical comparisons."])
(root / "docs" / "MODEL_REPORT.md").write_text("\n".join(lines)+"\n", encoding="utf-8")
print("Reported", len(rows), "models.")

