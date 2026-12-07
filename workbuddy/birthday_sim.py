"""生日悖论模拟核心（窗口 1 交付物）。

用蒙特卡洛模拟回答一个反直觉的问题：n 个人里，至少两人同一天生日的概率是多少？

范围（只做窗口 1 的事）：
- 随机生成生日、判断有没有重复、重复多次模拟得到频率；
- 理论精确值属于窗口 2（theory.py），曲线图属于窗口 3（plot_curve.py），本文件不涉及。

建模假设：生日按 1..365 均匀抽样，不考虑 2 月 29 日。
闰年多出的那天约占 0.07%，对 23 人这个量级的结论影响远小于模拟误差。

在 Jupyter 里可以直接用：
    import sys; sys.path.insert(0, "workbuddy")
    import birthday_sim
    birthday_sim.simulate_probability(23, trials=10000, seed=20261208)
"""

from __future__ import annotations

import numpy as np

DAYS_IN_YEAR = 365
DEFAULT_TRIALS = 10_000


def simulate_once(n_people: int, days: int = DAYS_IN_YEAR, rng: np.random.Generator | None = None) -> bool:
    """模拟一组 n_people 个人，返回这一组是否出现重复生日。

    单组的直观实现，方便逐步调试和阅读；批量求概率请用 simulate_probability。
    """
    if n_people < 1:
        raise ValueError("n_people 必须是正整数")
    if rng is None:
        rng = np.random.default_rng()

    birthdays = rng.integers(1, days + 1, size=n_people)
    return bool(np.unique(birthdays).size < n_people)


def simulate_probability(
    n_people: int,
    trials: int = DEFAULT_TRIALS,
    days: int = DAYS_IN_YEAR,
    seed: int | None = None,
    rng: np.random.Generator | None = None,
) -> float:
    """模拟 trials 组、每组 n_people 个人，返回"至少两人同一天生日"的频率。

    向量化实现：一次性抽出 trials x n_people 的生日矩阵，按行排序后检查相邻元素是否相等。
    每一行内部有重复，就说明那一组命中了同生日。

    seed 固定时结果可复现；不传 seed 则每次不同。
    """
    if n_people < 1:
        raise ValueError("n_people 必须是正整数")
    if n_people > days + 1:
        # 超过 366 人必然重复，模拟结果会直接是 1.0，没必要算。
        return 1.0
    if trials < 1:
        raise ValueError("trials 必须是正整数")

    if rng is None and seed is not None:
        rng = np.random.default_rng(seed)
    elif rng is None:
        rng = np.random.default_rng()

    birthdays = rng.integers(1, days + 1, size=(trials, n_people))
    ordered = np.sort(birthdays, axis=1)
    has_duplicate = (np.diff(ordered, axis=1) == 0).any(axis=1)
    return float(has_duplicate.mean())


def _main() -> int:
    """窗口 1 的验收自检：23 人、10000 次模拟，概率应落在 48%–53%。"""
    n_people = 23
    trials = DEFAULT_TRIALS
    seed = 20261208

    probability = simulate_probability(n_people, trials=trials, seed=seed)
    low, high = 0.48, 0.53
    passed = low <= probability <= high

    print(f"人数: {n_people}")
    print(f"模拟次数: {trials}")
    print(f"随机种子: {seed}")
    print(f"至少两人同生日概率: {probability:.4f} ({probability:.2%})")
    print(f"验收区间: {low:.0%}–{high:.0%}")
    print("结果: PASS" if passed else "结果: FAIL")

    return 0 if passed else 1


if __name__ == "__main__":
    raise SystemExit(_main())
