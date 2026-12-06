"""Tabular (clinical) branch: gradient-boosted trees with calibration.

LightGBM is the primary choice (fast on CPU, native missing-value handling,
strong on small/medium tabular data, built-in TreeSHAP via pred_contrib).
CatBoost / XGBoost / TabNet are supported as comparators in experiments via
`build_tabular_model(kind)` when the packages are installed; a scikit-learn
HistGradientBoosting fallback keeps the pipeline runnable anywhere.
"""
from __future__ import annotations

import json
from pathlib import Path

import numpy as np
from sklearn.isotonic import IsotonicRegression
from sklearn.linear_model import LogisticRegression


class CalibratedTabularModel:
    def __init__(self, kind: str = "lightgbm", feature_names: list[str] | None = None, **params):
        self.kind, self.feature_names, self.params = kind, feature_names, params
        self.model = None
        self.calibrator = None

    # -- construction ------------------------------------------------------ #
    def _build(self):
        if self.kind == "lightgbm":
            import lightgbm as lgb
            p = dict(n_estimators=300, learning_rate=0.03, num_leaves=15, min_child_samples=20,
                     subsample=0.8, subsample_freq=1, colsample_bytree=0.8, reg_lambda=1.0,
                     class_weight="balanced", verbose=-1)
            p.update(self.params)
            return lgb.LGBMClassifier(**p)
        if self.kind == "xgboost":
            import xgboost as xgb
            return xgb.XGBClassifier(n_estimators=300, max_depth=4, learning_rate=0.05, subsample=0.8, **self.params)
        if self.kind == "catboost":
            from catboost import CatBoostClassifier
            return CatBoostClassifier(iterations=500, depth=4, verbose=False, auto_class_weights="Balanced", **self.params)
        if self.kind == "tabnet":
            # Optional comparator (pip install pytorch-tabnet). TabNet needs dense float input: impute medians first.
            from pytorch_tabnet.tab_model import TabNetClassifier
            from sklearn.base import BaseEstimator, ClassifierMixin
            from sklearn.impute import SimpleImputer

            class _TabNet(BaseEstimator, ClassifierMixin):
                def __init__(self, **kw): self.kw = kw
                def fit(self, X, y):
                    self.imp_ = SimpleImputer(strategy="median").fit(X)
                    self.net_ = TabNetClassifier(n_d=8, n_a=8, n_steps=3, seed=0, verbose=0, **self.kw)
                    self.net_.fit(self.imp_.transform(X).astype("float32"), np.asarray(y), max_epochs=100, patience=15)
                    self.classes_ = np.array([0, 1]); return self
                def predict_proba(self, X):
                    return self.net_.predict_proba(self.imp_.transform(X).astype("float32"))
            return _TabNet(**self.params)
        if self.kind == "logistic":
            from sklearn.pipeline import make_pipeline
            from sklearn.impute import SimpleImputer
            from sklearn.preprocessing import StandardScaler
            return make_pipeline(SimpleImputer(strategy="median"), StandardScaler(),
                                 LogisticRegression(max_iter=2000, class_weight="balanced", C=0.5))
        if self.kind == "hgb":
            from sklearn.ensemble import HistGradientBoostingClassifier
            return HistGradientBoostingClassifier(max_iter=300, learning_rate=0.05, class_weight="balanced")
        raise ValueError(self.kind)

    # -- fit / predict ----------------------------------------------------- #
    def fit(self, X, y, X_cal=None, y_cal=None):
        self.model = self._build()
        self.model.fit(X, y)
        if X_cal is not None and len(np.unique(y_cal)) == 2:
            raw = self._raw(X_cal)
            self.calibrator = IsotonicRegression(out_of_bounds="clip", y_min=1e-4, y_max=1 - 1e-4).fit(raw, y_cal)
        return self

    def _raw(self, X):
        return self.model.predict_proba(X)[:, 1]

    def predict_proba(self, X):
        p = self._raw(X)
        return self.calibrator.predict(p) if self.calibrator is not None else p

    def contributions(self, X) -> np.ndarray:
        """Per-feature log-odds contributions (TreeSHAP for LightGBM). Last column = bias."""
        if self.kind == "lightgbm":
            return self.model.booster_.predict(X, pred_contrib=True)
        if self.kind == "tabnet":
            # Optional comparator (pip install pytorch-tabnet). TabNet needs dense float input: impute medians first.
            from pytorch_tabnet.tab_model import TabNetClassifier
            from sklearn.base import BaseEstimator, ClassifierMixin
            from sklearn.impute import SimpleImputer

            class _TabNet(BaseEstimator, ClassifierMixin):
                def __init__(self, **kw): self.kw = kw
                def fit(self, X, y):
                    self.imp_ = SimpleImputer(strategy="median").fit(X)
                    self.net_ = TabNetClassifier(n_d=8, n_a=8, n_steps=3, seed=0, verbose=0, **self.kw)
                    self.net_.fit(self.imp_.transform(X).astype("float32"), np.asarray(y), max_epochs=100, patience=15)
                    self.classes_ = np.array([0, 1]); return self
                def predict_proba(self, X):
                    return self.net_.predict_proba(self.imp_.transform(X).astype("float32"))
            return _TabNet(**self.params)
        if self.kind == "logistic":
            lr = self.model[-1]
            Z = self.model[:-1].transform(X)
            return np.c_[Z * lr.coef_[0], np.full(len(X), lr.intercept_[0])]
        raise NotImplementedError(self.kind)

    # -- persistence ------------------------------------------------------- #
    def save(self, path: str | Path):
        import joblib
        Path(path).parent.mkdir(parents=True, exist_ok=True)
        joblib.dump(self, path)

    @staticmethod
    def load(path: str | Path) -> "CalibratedTabularModel":
        import joblib
        return joblib.load(path)
