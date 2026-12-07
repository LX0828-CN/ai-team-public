"""生日悖论理论概率（窗口 2 交付物）。

算出 2 到 60 人的精确概率，并与窗口 1 的模拟结果逐点对比。

范围边界：不画图（窗口 3），不写说明文档（窗口 4）。

公式
    p(n) = 1 - (365/365)(364/365)...((365-n+1)/365)
等价于 p(n) = 1 - 365!/((365-n)! · 365^n)，这里用连乘实现，避免阶乘溢出。

注意一个常见错解：p = 1 - (364/365)^n 是"某一个人和我同生日"，
n 个人只构成 n 对比较；但"至少两人同生日"是 C(n,2) 对两两比较，
所以 23 个人有 253 对，概率自然高得多。

在 Jupyter 里可以直接用：
    import sys; sys.path.insert(0, "workbuddy")
    import theory
    theory.exact_probability(23)          # 0.5072972343239854
    theory.compare_with_simulation()      # 与模拟逐点对比
"""

from __future__ import annotations

from birthday_sim import DAYS_IN_YEAR, DEFAULT_TRIALS, simulate_probability

MAX_ACCEPTABLE_GAP_PP = 3.0  # 计划要求：模拟与理论误差在 3 个百分点以内


def exact_probability(n_people: int, days: int = DAYS_IN_YEAR) -> float:
    """n 个人中至少两人同一天生日的精确概率。

    用连乘累积"所有人都不重复"的概率，再取补集：
        p = 1 - ∏_{i=0}^{n-1} (days - i) / days
    n > days + 1 时必然重复（抽屉原理），直接返回 1.0。
    """
    if n_people < 1:
        raise ValueError("n_people 必须是正整数")
    if n_people > days + 1:
        return 1.0

    no_duplicate = 1.0
    for i in range(n_people):
        no_duplicate *= (days - i) / days
    return 1.0 - no_duplicate


def exact_probabilities(n_min: int = 2, n_max: int = 60, days: int = DAYS_IN_YEAR) -> list[tuple[int, float]]:
    """返回 [(n, p(n)), ...]，n 从 n_min 到 n_max（含端点）。"""
    if n_min > n_max:
        raise ValueError("n_min 不能大于 n_max")
    return [(n, exact_probability(n, days)) for n in range(n_min, n_max + 1)]


def compare_with_simulation(
    n_min: int = 2,
    n_max: int = 60,
    trials: int = DEFAULT_TRIALS,
    seed: int | None = 20261208,
    days: int = DAYS_IN_YEAR,
) -> dict:
    """理论值与模拟值逐点对比。

    返回 dict：
        rows          每条 {n, theory, simulated, gap_pp}
        max_gap_pp    最大绝对偏差（百分点）
        max_gap_at    偏差最大时的人数
    gap_pp = |模拟 - 理论| × 100，单位是百分点，不是相对误差。
    """
    rows = []
    for n in range(n_min, n_max + 1):
        theoretical = exact_probability(n, days)
        simulated = simulate_probability(n, trials=trials, seed=seed, days=days)
        rows.append(
            {
                "n": n,
                "theory": theoretical,
                "simulated": simulated,
                "gap_pp": abs(simulated - theoretical) * 100,
            }
        )

    worst = max(rows, key=lambda row: row["gap_pp"])
    return {
        "rows": rows,
        "max_gap_pp": worst["gap_pp"],
        "max_gap_at": worst["n"],
    }


def _main() -> int:
    """窗口 2 的验收自检：2–60 人理论值，与模拟对比偏差 ≤ 3 个百分点。"""
    result = compare_with_simulation()

    highlights = {2, 10, 23, 30, 40, 60}
    print(f"{'人数':>4} {'理论概率':>10} {'模拟概率':>10} {'偏差(百分点)':>12}")
    print("-" * 42)
    for row in result["rows"]:
        if row["n"] in highlights:
            print(
                f"{row['n']:>4} {row['theory']:>10.4f} {row['simulated']:>10.4f} {row['gap_pp']:>12.2f}"
            )

    print("-" * 42)
    print(f"最大偏差: {result['max_gap_pp']:.2f} 个百分点（出现在 {result['max_gap_at']} 人）")
    print(f"验收阈值: {MAX_ACCEPTABLE_GAP_PP:.1f} 个百分点")

    passed = result["max_gap_pp"] <= MAX_ACCEPTABLE_GAP_PP
    print(f"23 人理论值: {exact_probability(23):.4f}（计划标注理论值 50.7%）")
    print("结果: PASS" if passed else "结果: FAIL")

    return 0 if passed else 1


if __name__ == "__main__":
    raise SystemExit(_main())
