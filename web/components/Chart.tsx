"use client";

import { useEffect, useRef, useState } from "react";
import type { Config, Data, Layout, PlotlyHTMLElement, Template } from "plotly.js";
import styles from "./workspace.module.css";

type Figure = { data: Data[]; layout: Partial<Layout> };

const CONFIG: Partial<Config> = {
  displaylogo: false,
  responsive: true,
  modeBarButtonsToRemove: ["select2d", "lasso2d"],
};

/** The Plotly template of the current theme, built on the DESIGN.md tokens: the
 * interface's font, series in blue, amber then grey, discreet grids. Read again when
 * the theme changes (light and dark set other token values). */
function template(): Template {
  const css = getComputedStyle(document.documentElement);
  const v = (name: string) => css.getPropertyValue(name).trim();
  const axis = {
    gridcolor: v("--line"),
    linecolor: v("--line-deco"),
    zerolinecolor: v("--line-deco"),
    tickcolor: v("--line-deco"),
    automargin: true,
    title: { standoff: 8 },
  };
  return {
    layout: {
      colorway: [v("--blue"), v("--threshold"), v("--text-3"), v("--link")],
      font: { family: getComputedStyle(document.body).fontFamily, color: v("--text-2"), size: 12 },
      paper_bgcolor: "rgba(0,0,0,0)",
      plot_bgcolor: "rgba(0,0,0,0)",
      separators: ", ", // French: decimal comma, space between thousands
      xaxis: axis,
      yaxis: axis,
      legend: { font: { color: v("--text-2") }, bgcolor: "rgba(0,0,0,0)" },
      hoverlabel: { bgcolor: v("--surface"), bordercolor: v("--line-field"), font: { color: v("--text") } },
    },
  } as Template;
}

function themed(layout: Partial<Layout>): Partial<Layout> {
  return {
    ...layout,
    template: template(),
    title: undefined, // shown above the chart, where it can wrap
    autosize: true,
    margin: { l: 8, r: 16, t: 28, b: 8 },
  };
}

/** A chart of the visualisation agent (Plotly JSON), drawn live: hover, zoom, download.
 * Plotly (its cartesian build) loads only when a chart is shown. */
export function Chart({ src, label, size = "small" }: { src: string; label: string; size?: "small" | "large" }) {
  const box = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const [title, setTitle] = useState("");

  useEffect(() => {
    const el = box.current as PlotlyHTMLElement | null;
    if (!el) return;
    let stop = false;
    let cleanup = () => {};
    (async () => {
      try {
        const [response, { default: Plotly }] = await Promise.all([
          fetch(src),
          import("plotly.js-cartesian-dist-min"),
        ]);
        if (!response.ok) throw new Error(String(response.status));
        const figure: Figure = await response.json();
        if (stop) return;
        setTitle(String((figure.layout.title as { text?: string } | undefined)?.text ?? ""));
        const draw = () => Plotly.react(el, figure.data, themed(figure.layout), CONFIG);
        await draw();
        const theme = new MutationObserver(draw);
        theme.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
        const resize = new ResizeObserver(() => Plotly.Plots.resize(el)); // the columns can be resized
        resize.observe(el);
        cleanup = () => {
          theme.disconnect();
          resize.disconnect();
          Plotly.purge(el);
        };
        if (stop) cleanup();
      } catch {
        if (!stop) setFailed(true);
      }
    })();
    return () => {
      stop = true;
      cleanup();
    };
  }, [src]);

  if (failed) return <p className={styles.noteError}>Le graphique n’a pas pu être affiché.</p>;
  return (
    <figure className={styles.chart}>
      {title && <figcaption>{title}</figcaption>}
      <div
        ref={box}
        className={styles.noteChart}
        data-size={size}
        role="img"
        aria-label={title ? `${label} : ${title}` : label}
      />
    </figure>
  );
}
