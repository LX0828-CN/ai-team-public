"""生日悖论概率曲线（窗口 3 交付物）。

把窗口 1 的模拟值与窗口 2 的理论值画在同一张图里：
横轴 2–60 人，纵轴概率，23 人处标注 50.7%。

产物：workbuddy/birthday_curve.png

在 Jupyter 里可以直接用：
    import sys; sys.path.insert(0, "workbuddy")
    import plot_curve
    plot_curve.draw_curve()          # 返回保存路径
"""

from __future__ import annotations

from pathlib import Path

import matplotlib

matplotlib.use("Agg")  # 无界面环境也能出图，Jupyter 中同样可用

import matplotlib.pyplot as plt

from theory import exact_probabilities

DEFAULT_TRIALS = 10_000
DEFAULT_SEED = 20261208
OUTPUT_PATH = Path(__file__).with_name("birthday_curve.png")

# 标注点：计划要求 23 人处标出 50.7%
ANNOTATE_N = 23
CJK_FONTS = ("Microsoft YaHei", "SimHei", "Noto Sans CJK SC", "PingFang SC", "Heiti SC")


def _pick_cjk_font() -> str | None:
    """挑一个系统里可用的中文字体，找不到就退回英文标签，避免出现方块。"""
    from matplotlib import font_manager

    available = {font.name for font in font_manager.fontManager.ttflist}
    for name in CJK_FONTS:
        if name in available:
            return name
    return None


def _labels(has_cjk: bool) -> dict[str, str]:
    if has_cjk:
        return {
            "title": "生日悖论：至少两人同生日的概率",
            "xlabel": "人数 n",
            "ylabel": "至少两人同生日的概率",
            "simulated": "模拟值（10000 次/点）",
            "theory": "理论值",
            "half": "50% 分界线",
            "note": "23 人 ≈ 50.7%",
        }
    return {
        "title": "Birthday paradox: probability of a shared birthday",
        "xlabel": "Number of people (n)",
        "ylabel": "P(at least one shared birthday)",
        "simulated": "Simulated (10k trials per point)",
        "theory": "Theoretical",
        "half": "50% line",
        "note": "n=23 -> 50.7%",
    }


def draw_curve(
    n_min: int = 2,
    n_max: int = 60,
    trials: int = DEFAULT_TRIALS,
    seed: int | None = DEFAULT_SEED,
    output_path: Path | str = OUTPUT_PATH,
) -> Path:
    """画并保存概率曲线，返回图片路径。"""
    import numpy as np

    from birthday_sim import simulate_probability

    people = list(range(n_min, n_max + 1))
    theory_values = [p for _, p in exact_probabilities(n_min, n_max)]
    simulated_values = [simulate_probability(n, trials=trials, seed=seed) for n in people]

    font = _pick_cjk_font()
    text = _labels(font is not None)
    if font:
        plt.rcParams["font.sans-serif"] = [font]
    plt.rcParams["axes.unicode_minus"] = False

    fig, ax = plt.subplots(figsize=(9, 5.2), dpi=150)
    ax.plot(people, simulated_values, color="#2f6fd0", linewidth=1.8, label=text["simulated"])
    ax.plot(people, theory_values, color="#d9480f", linewidth=1.8, linestyle="--", label=text["theory"])
    ax.axhline(0.5, color="#868e96", linewidth=1.0, linestyle=":", label=text["half"])

    theory_at_n = dict(zip(people, theory_values))[ANNOTATE_N]
    ax.plot([ANNOTATE_N], [theory_at_n], "o", color="#d9480f", markersize=6, zorder=5)
    ax.annotate(
        f"{ANNOTATE_N}人 {theory_at_n:.1%}",
        xy=(ANNOTATE_N, theory_at_n),
        xytext=(ANNOTATE_N + 6, theory_at_n - 0.22),
        arrowprops={"arrowstyle": "->", "color": "#d9480f", "linewidth": 1.2},
        fontsize=10,
        color="#d9480f",
    )

    ax.set_title(text["title"], fontsize=13, pad=12)
    ax.set_xlabel(text["xlabel"], fontsize=11)
    ax.set_ylabel(text["ylabel"], fontsize=11)
    ax.set_xlim(n_min, n_max)
    ax.set_ylim(0, 1.02)
    ax.set_xticks(range(n_min, n_max + 1, 4))
    ax.set_yticks(np.arange(0, 1.01, 0.1))
    ax.yaxis.set_major_formatter(matplotlib.ticker.PercentFormatter(xmax=1.0, decimals=0))
    ax.grid(True, alpha=0.3)
    ax.legend(loc="lower right", frameon=False)

    fig.tight_layout()
    path = Path(output_path)
    fig.savefig(path)
    plt.close(fig)
    return path


def _main() -> int:
    """窗口 3 的验收自检：图能生成、文件非空、23 人处标注为 50.7%。"""
    path = draw_curve()
    size_kb = path.stat().st_size / 1024

    from theory import exact_probability

    annotated = exact_probability(ANNOTATE_N)
    passed = path.exists() and size_kb > 10 and round(annotated, 3) == 0.507

    print(f"输出文件: {path.name}")
    print(f"文件大小: {size_kb:.1f} KB")
    print(f"横轴范围: 2–60 人")
    print(f"{ANNOTATE_N} 人标注值: {annotated:.4f} ({annotated:.1%})")
    print("结果: PASS" if passed else "结果: FAIL")

    return 0 if passed else 1


if __name__ == "__main__":
    raise SystemExit(_main())
