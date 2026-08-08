#!/usr/bin/env python3
"""
PlanRight standardized Skill-Gap Radar chart.

Usage: python3 chart_radar.py <input.json> <output.png>

Implements the Skill-Gap Radar Chart visual requirement from
references/master-prompt.md (gold line, navy fill, fixed 0-10 axis,
"Current Position vs. Requirements" title). This script is the single
source of truth for that styling — it is not regenerated per run. Callers
supply only labels and scores, matching
references/builders/schema/radar-input.schema.json.
"""
import json
import sys

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np

NAVY = "#1F3864"
GOLD = "#C9A84C"
MAX_REQUIREMENTS = 8


def main():
    if len(sys.argv) != 3:
        sys.exit("Usage: python3 chart_radar.py <input.json> <output.png>")
    input_path, output_path = sys.argv[1], sys.argv[2]

    with open(input_path, "r", encoding="utf-8") as f:
        data = json.load(f)

    for key in ("labels", "scores"):
        if key not in data:
            sys.exit(f"radar input JSON is missing required field: {key}. "
                      f"See references/builders/schema/radar-input.schema.json.")

    labels = data["labels"]
    scores = data["scores"]
    if len(labels) != len(scores):
        sys.exit(f"radar input JSON: labels ({len(labels)}) and scores ({len(scores)}) must be the same length.")
    if len(labels) > MAX_REQUIREMENTS:
        sys.exit(f"radar input JSON: at most {MAX_REQUIREMENTS} requirements are supported "
                  f"(chart the {MAX_REQUIREMENTS} most decision-relevant); got {len(labels)}.")
    if not labels:
        sys.exit("radar input JSON: labels/scores must be non-empty.")

    num_vars = len(labels)
    angles = np.linspace(0, 2 * np.pi, num_vars, endpoint=False).tolist()
    scores_plot = scores + scores[:1]
    angles_plot = angles + angles[:1]

    fig, ax = plt.subplots(figsize=(7.5, 7.5), subplot_kw=dict(polar=True))
    fig.patch.set_facecolor("white")

    ax.set_theta_offset(np.pi / 2)
    ax.set_theta_direction(-1)

    ax.plot(angles_plot, scores_plot, color=GOLD, linewidth=2.5, zorder=3)
    ax.fill(angles_plot, scores_plot, color=NAVY, alpha=0.75, zorder=2)
    ax.scatter(angles_plot, scores_plot, color=GOLD, s=45, zorder=4, edgecolors=NAVY, linewidths=0.8)

    ax.set_xticks(angles)
    ax.set_xticklabels(labels, fontsize=9.5, color=NAVY, fontweight="bold")

    ax.set_ylim(0, 10)
    ax.set_yticks([2, 4, 6, 8, 10])
    ax.set_yticklabels(["2", "4", "6", "8", "10"], fontsize=8, color="#666666")
    ax.yaxis.grid(True, color="#cccccc", linewidth=0.7)
    ax.xaxis.grid(True, color="#dddddd", linewidth=0.7)
    ax.spines["polar"].set_color("#cccccc")

    for angle, score in zip(angles, scores):
        ax.text(angle, score + 0.9, str(score), ha="center", va="center",
                fontsize=9, fontweight="bold", color=NAVY)

    plt.title("Current Position vs. Requirements", fontsize=15, fontweight="bold",
              color=NAVY, pad=32)

    plt.tight_layout()
    plt.savefig(output_path, dpi=200, facecolor="white", bbox_inches="tight")
    print(f"saved {output_path}")


if __name__ == "__main__":
    main()
