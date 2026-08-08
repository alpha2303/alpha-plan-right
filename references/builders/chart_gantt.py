#!/usr/bin/env python3
"""
PlanRight standardized Roadmap Timeline (Gantt-style) chart.

Usage: python3 chart_gantt.py <input.json> <output.png>

Implements the Roadmap Timeline Chart visual requirement from
references/master-prompt.md (navy/gold/accent cycling colors, weekly x-axis
ticks, "The Roadmap" title). This script is the single source of truth for
that styling — it is not regenerated per run. Callers supply only the phase
list and date range, matching
references/builders/schema/gantt-input.schema.json.
"""
import json
import sys
from datetime import date

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import matplotlib.dates as mdates

NAVY = "#1F3864"
GOLD = "#C9A84C"
ACCENT = "#7A9CC6"
COLORS = [NAVY, GOLD, ACCENT]


def parse_date(s):
    return date.fromisoformat(s)


def main():
    if len(sys.argv) != 3:
        sys.exit("Usage: python3 chart_gantt.py <input.json> <output.png>")
    input_path, output_path = sys.argv[1], sys.argv[2]

    with open(input_path, "r", encoding="utf-8") as f:
        data = json.load(f)

    for key in ("windowLabel", "rangeStart", "rangeEnd", "phases"):
        if key not in data:
            sys.exit(f"gantt input JSON is missing required field: {key}. "
                      f"See references/builders/schema/gantt-input.schema.json.")
    if not data["phases"]:
        sys.exit("gantt input JSON: phases must be a non-empty list.")

    range_start = parse_date(data["rangeStart"])
    range_end = parse_date(data["rangeEnd"])
    phases = [
        (p["name"], parse_date(p["start"]), parse_date(p["end"]), COLORS[i % len(COLORS)])
        for i, p in enumerate(data["phases"])
    ]

    fig, ax = plt.subplots(figsize=(10, 4.2))
    fig.patch.set_facecolor("white")

    for i, (name, start, end, color) in enumerate(phases):
        y = len(phases) - i
        duration = (end - start).days + 1
        ax.barh(y, duration, left=start, height=0.6, color=color, edgecolor="white", linewidth=1.2, zorder=3)
        ax.text(mdates.date2num(start) - 1, y, name.replace("\n", " "), ha="right", va="center",
                fontsize=8.8, color="#1F3864", fontweight="bold")

    ax.set_yticks([])
    ax.set_xlim(range_start, range_end)
    ax.xaxis.set_major_locator(mdates.WeekdayLocator(byweekday=mdates.MO, interval=2))
    ax.xaxis.set_major_formatter(mdates.DateFormatter("%b %d"))
    plt.setp(ax.get_xticklabels(), rotation=0, fontsize=8.5, color="#444444")

    ax.spines["top"].set_visible(False)
    ax.spines["right"].set_visible(False)
    ax.spines["left"].set_visible(False)
    ax.grid(axis="x", color="#e0e0e0", linewidth=0.7, zorder=0)

    ax.set_xlabel(data["windowLabel"], fontsize=9.5, color="#1F3864", fontweight="bold", labelpad=10)
    plt.title("The Roadmap", fontsize=16, fontweight="bold", color="#1F3864", pad=16)

    plt.subplots_adjust(left=0.28, right=0.97, top=0.85, bottom=0.2)
    plt.savefig(output_path, dpi=200, facecolor="white", bbox_inches="tight")
    print(f"saved {output_path}")


if __name__ == "__main__":
    main()
