"""Browser-side Matplotlib figures. Inputs contain only the selected plot series."""
import io
import json
import math
import textwrap

import matplotlib as mpl
mpl.use("Agg")
from matplotlib import font_manager
from matplotlib.backends.backend_agg import FigureCanvasAgg
from matplotlib.collections import LineCollection
from matplotlib.figure import Figure
from matplotlib.lines import Line2D
import numpy as np

font_manager.fontManager.addfont("/tmp/tc.ttf")
tc = font_manager.FontProperties(fname="/tmp/tc.ttf").get_name()
mpl.rcParams.update({"font.family": ["DejaVu Sans", tc], "axes.unicode_minus": False,
                     "text.parse_math": False, "path.simplify": False})
DATASETS = {"NAS201-C10": "CIFAR-10", "NAS201-C100": "CIFAR-100", "NAS201-IN16": "ImageNet16-120"}
MARKERS = ("o", "s", "^", "D", "v", "P", "X")
fig = None


def title(dataset):
    return "NASBench101" if dataset == "NAS101" else f"NASBench201 ({DATASETS[dataset]})"


def convergence(p, width, height):
    narrow = width < 770
    outside = p["legend"] and len(p["panels"][0]) > 12
    axes = fig.subplots(2, 1, sharex=True) if narrow else fig.subplots(1, 2, sharex=True)
    if narrow:
        fig.subplots_adjust(left=68/width, right=.97, top=.946, bottom=.08, hspace=.36)
    else:
        fig.subplots_adjust(left=max(68/width, .075), right=.98, bottom=.16, top=.88,
                            wspace=max(.23, 190/width))
    legends = []
    for i, (ax, metric, entries) in enumerate(zip(axes, ("HV", "IGD"), p["panels"])):
        ax.set(title=title(p["ds"]) + (" · Search space" if p.get("searchSpace") else ""), xlabel="#Evals", ylabel=metric)
        ax.grid(True, linestyle="--", alpha=.5)
        ax.tick_params(labelbottom=True, labelsize=9 if width < 1150 else 10)
        ax.locator_params(axis="x", nbins=max(3, min(10, int(ax.get_position().width * width / 64))))
        for s in entries:
            label = s["name"]
            if p["ranked"] and s["score"] is not None:
                label += f'  ({s["score"]:.6g})'
            if len(label) > 36:
                label = textwrap.fill(label, 36)
            stroke = s["stroke"]
            dots = stroke["type"] == "none"
            ax.plot(s["grid"], s["avg"], color=s["color"], label=label,
                    linewidth=stroke["width"], linestyle=stroke["type"], alpha=stroke["alpha"],
                    marker="." if dots or s["isolated"] else None,
                    markevery=None if dots else s["isolated"])
            if "lower" in s:
                ax.fill_between(s["grid"], np.asarray(s["lower"], float),
                                np.asarray(s["upper"], float), color=s["color"], alpha=.12, linewidth=0)
        if outside:
            cols = max(1, int(ax.get_position().width * width / 315))
            legends.append(ax.legend(loc="upper center", fontsize=8, ncol=cols,
                                     borderaxespad=0, columnspacing=1))
        elif p["legend"]:
            ax.legend(loc="upper right" if i else "lower right",
                      fontsize=8 if width < 1150 or len(entries) > 12 else "small")
    axes[0].set_xlim(left=0)
    if outside:
        # Reserve a separate row for each long legend, leaving both plots readable.
        legend_h = max(g.get_window_extent(fig.canvas.get_renderer()).height for g in legends)
        panel_h = max(340, height*.42 if narrow else height*.72)
        total = panel_h + 140 + legend_h
        fig.set_figheight(total * (2 if narrow else 1)/100)
        for i, (ax, legend) in enumerate(zip(axes, legends)):
            pos = ax.get_position()
            bottom = ((1-i)*total if narrow else 0) + legend_h + 80
            ax.set_position([pos.x0, bottom/fig.bbox.height, pos.width, panel_h/fig.bbox.height])
            legend.set_bbox_to_anchor((.5, -60/panel_h))
    return axes


def front_legend(ax, p, width, height):
    """Wrap each selected experiment/reference once, including missing runs."""
    entries = p["entries"]
    outside = p["legend"] and entries
    below = p["kind"] == "parallel" or width < 860 or len(entries)*19 > .66*height
    left = max(.12 if not p["validation"] else .16, 62/width)
    fig.subplots_adjust(left=left, right=.94, top=1-78/height,
                        bottom=(120 if p["kind"] == "parallel" else 80)/height)
    if not outside:
        return
    handles = []
    cols = max(1, int(width / 245)) if below else 1
    for row in entries:
        ref, missing = row.get("reference"), not row["drawn"]
        label = row["name"]
        if missing:
            label += " · 無資料"
        elif p["all"] and not row.get("ideal"):
            label += f' · {row["drawn"]} runs'
        stroke = row.get("stroke", {})
        handles.append(Line2D([], [], color="#788480" if missing else row["color"],
                              linestyle="none" if missing else stroke.get("type", "none"),
                              marker="D" if ref else "o", markerfacecolor="none" if missing else None,
                              linewidth=stroke.get("width", 1), markersize=5,
                              alpha=stroke["alpha"] if stroke.get("custom") and not missing else 1,
                              label="\n".join(textwrap.wrap(label, 30 if below else 34))))
    if below:
        legend = fig.legend(handles=handles, loc="lower center", bbox_to_anchor=(.5, .008),
                            ncol=min(cols, len(handles)), columnspacing=1, fontsize=8, frameon=False)
        bounds = legend.get_window_extent(fig.canvas.get_renderer())
        while bounds.width > width-4 and cols > 1:
            cols -= 1
            legend.remove()
            legend = fig.legend(handles=handles, loc="lower center", bbox_to_anchor=(.5, .008),
                                ncol=cols, columnspacing=1, fontsize=8, frameon=False)
            bounds = legend.get_window_extent(fig.canvas.get_renderer())
        bottom = bounds.y1 + (112 if p["kind"] == "parallel" else 74)
        if bottom > height-330:
            height = math.ceil(bottom+330)
            fig.set_figheight(height/100)
        fig.subplots_adjust(bottom=bottom/height, top=1-78/height)
    else:
        legend = ax.legend(handles=handles, loc="upper left", bbox_to_anchor=(1.02, 1),
                           fontsize=8, frameon=False)
        required = legend.get_window_extent(fig.canvas.get_renderer()).width + 40
        fig.subplots_adjust(right=min(.76, 1-required/width))


def front(p, width, height):
    space, parallel = p["kind"] == "3d", p["kind"] == "parallel"
    ax = fig.add_subplot(projection="3d" if space else None)
    labels = p["labels"]
    ax.set_title(p["title"], fontsize=12, pad=14)
    ax.grid(True, alpha=.2)
    for s in p["lines"]:
        a = np.asarray(s["pts"], float)
        ref = s.get("reference")
        stroke = s.get("stroke")
        if stroke:
            style = dict(color=s["color"], linewidth=stroke["width"],
                         linestyle=stroke["type"], alpha=stroke["alpha"])
        if parallel:
            if stroke["type"] == "none":
                ax.scatter(np.tile(np.arange(len(labels)), len(a)), a.ravel(),
                           color=s["color"], marker="D" if ref else "o", s=14, alpha=stroke["alpha"])
            else:
                segments = np.empty((len(a), len(labels), 2))
                segments[:, :, 0] = np.arange(len(labels))
                segments[:, :, 1] = a
                ax.add_collection(LineCollection(segments, **style))
        else:
            marker = "D" if ref else MARKERS[s["position"] % len(MARKERS)]
            background = s.get("history", False)
            ax.scatter(*a.T, color=s["color"], marker=marker, s=10 if background else 34,
                       alpha=stroke["alpha"] if stroke else .85, zorder=0.8 if background else 1)
            if s["connect"] and not space and stroke and stroke["type"] != "none":
                ax.plot(*a.T, **style)
    if parallel:
        angle = 15 if width/len(labels) >= 140 else 55
        tick_labels = [f"{name}  [{mode}]\n{lo:.4g} … {hi:.4g}"
                       for name, (mode, lo, hi) in zip(labels, p["ranges"])]
        ax.set_xticks(range(len(labels)), tick_labels, rotation=angle,
                      fontsize=8 if angle > 15 else 9)
        ax.set_xlim(-.05*(len(labels)-1), 1.05*(len(labels)-1))
        ax.set_ylim(-.05, 1.05)
        ax.set_ylabel("Common normalized scale (0 = better)")
    else:
        ax.set_xlabel(labels[0], labelpad=8)
        ax.set_ylabel(labels[1], labelpad=8)
        if space:
            ax.set_zlabel(labels[2], labelpad=8)
            ax.view_init(elev=24, azim=-55)
    front_legend(ax, p, width, height)
    return [ax]


def create(p, width, height):
    global fig
    if fig is not None:
        fig.clear()
    if p["kind"] == "convergence":
        if width < 770:
            height = max(height, 820)
    fig = Figure(figsize=(width/100, height/100), dpi=100, facecolor="white")
    FigureCanvasAgg(fig)
    if p["kind"] == "convergence":
        convergence(p, width, height)
    else:
        front(p, width, height)


def set_view(ax, state):
    ax.set_xlim(state["x"])
    ax.set_ylim(state["y"])
    if ax.name == "3d":
        ax.set_zlim(state["z"])
        ax.view_init(elev=state["elev"], azim=state["azim"])


def camera(view):
    # Same projection as the local WebAgg orbit preview, in canvas pixels.
    ax = fig.axes[0]
    set_view(ax, view[0])
    a = ax.transData.get_affine().get_matrix()
    screen = np.array([[a[0, 0], 0, 0, a[0, 2]],
                       [0, -a[1, 1], 0, fig.canvas.get_width_height()[1]-a[1, 2]],
                       [0, 0, 1, 0], [0, 0, 0, 1]])
    return json.dumps((screen @ ax.get_proj()).ravel().tolist())


def draw(view):
    if view:
        for ax, state in zip(fig.axes, view):
            set_view(ax, state)
    canvas = fig.canvas
    # Separate overlapping HV/IGD legends from the moving data. Save only
    # the small covered rectangles, then draw legends in their original order.
    legends = [ax.legend_ for ax in fig.axes if len(fig.axes) == 2 and ax.legend_]
    for legend in legends:
        legend.set_animated(True)
    try:
        canvas.draw()
    finally:
        for legend in legends:
            legend.set_animated(False)
    w, h = canvas.get_width_height()
    renderer = canvas.get_renderer()
    def bounds(artist):
        x0, y0, x1, y1 = artist.get_window_extent(renderer).extents
        return [max(0, math.floor(x0)-1), max(0, h-math.ceil(y1)-1),
                min(w, math.ceil(x1)+1), min(h, h-math.floor(y0)+1)]

    panels = []
    patches = []
    for ax in fig.axes:
        left, bottom, right, top = ax.bbox.extents
        panel = dict(rect=[left, h-top, right, h-bottom], x=ax.get_xlim(), y=ax.get_ylim())
        if ax.name == "3d":
            keep = [ax.title, *fig.legends] + ([ax.legend_] if ax.legend_ else [])
            panel.update(z=ax.get_zlim(), elev=ax.elev, azim=ax.azim, keep=[bounds(a) for a in keep])
        else:
            for i, (key, labels) in enumerate(zip("xy", (ax.get_xticklabels(), ax.get_yticklabels()))):
                lo, hi = panel[key]
                panel["ticks"+key] = [[float(t.get_position()[i]), *bounds(t)] for t in labels
                                      if t.get_text() and lo <= t.get_position()[i] <= hi]
        if ax.legend_ in legends:
            x0, y0, x1, y1 = bounds(ax.legend_)
            if y0 < h-bottom and y1 > h-top and x1 > x0:
                panel["legend"] = [x0, y0, x1, y1]
                patches.append(np.asarray(canvas.buffer_rgba())[y0:y1, x0:x1].tobytes())
            ax.draw_artist(ax.legend_)
        panels.append(panel)
    return json.dumps(dict(width=w, height=h, panels=panels)), b"".join([canvas.buffer_rgba(), *patches])


def export(fmt):
    output = io.BytesIO()
    fig.savefig(output, format=fmt, dpi=200)
    return output.getvalue()
