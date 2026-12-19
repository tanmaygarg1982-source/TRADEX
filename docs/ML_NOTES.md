# Machine learning research notes

## Research question

Can a sequence of technical features improve next-session close estimation over a last-close baseline? The result is an educational experiment. A model can be worse than the baseline.

## Inputs

Daily adjusted OHLCV is converted into eleven features using past observations only. These include one- and five-session log returns, SMA and EMA ratios, RSI, MACD ratio, Bollinger width, ATR ratio, volume change and two return lags.

## Training

Each example contains 30 sessions. The target is the next session's log return. The price estimate is the latest close multiplied by the exponential of the estimated return. A 32-unit LSTM and a dense layer predict the return. New training runs standardize the target using training-only statistics. Earlier bundled models retain their original target scale, recorded implicitly by the absence of target scaling metadata. XGBoost predicts whether the next return is positive from the latest feature row.

The examples are split chronologically into 70% training, 15% validation and 15% test. The scaler is fitted on the training interval only. Early stopping uses validation loss. Test examples are reserved for evaluation. The displayed interval uses validation residual dispersion and an approximate normal assumption. It has no guaranteed coverage.

## Evaluation

MAE is the average absolute error in price units. RMSE penalizes larger errors more strongly. Directional accuracy compares the classifier's direction with the observed next return. The naive baseline predicts the last close. The bundled synthetic model has a test MAE of approximately 41.52 versus 25.11 for the naive baseline and a directional accuracy of approximately 55.7%. These numbers describe one synthetic experiment.

Feature importance is XGBoost's importance measure. It is not causal evidence. The direction confidence is the larger class probability and is not a calibrated confidence level.

## Reproduction

From `backend`, run `python -m app.ml.train --symbol RELIANCE.NS --demo --epochs 5` with the virtual environment interpreter. The script writes the Keras model, XGBoost JSON and metadata. Remove `--demo` to request Yahoo data. Results may vary with library versions and data revisions.

The notebook walks through the feature transformation and saved evaluation. See the [model report](MODEL_REPORT.md) for each symbol. Model performance on a held-out period does not guarantee future results. The architecture was revised during development, so independent forward testing is needed.

