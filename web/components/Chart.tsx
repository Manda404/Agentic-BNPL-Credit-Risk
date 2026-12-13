"use client";

import { useEffect, useRef, useState } from "react";
import type { Config, Data, Layout, PlotlyHTMLElement } from "plotly.js-dist-min";
import styles from "./workspace.module.css";

type Figure = { data: Data[]; layout: Partial<Layout> };

const CONFIG: Partial<Config> = {
  displaylogo: false,
  responsive: true,
  modeBarButtonsToRemove: ["select2d", "lasso2d"],
};

/** The template's layout in the page's colours and font (read again when the theme changes). */
function themed(layout: Partial<Layout>): Partial<Layout> {
  const css = getComputedStyle(document.documentElement);
  const v = (name: string) => css.getPropertyValue(name).trim();
  const axis = { gridcolor: v("--line"), linecolor: v("--line"), zerolinecolor: v("--line"), automargin: true };
  return {
    ...layout,
    autosize: true,
    separators: ", ", // French: decimal comma, space between thousands
    paper_bgcolor: "rgba(0,0,0,0)",
    plot_bgcolor: "rgba(0,0,0,0)",
    font: { family: getComputedStyle(document.body).fontFamily, color: v("--text-2"), size: 12 },
    title: undefined, // shown above the chart, where it can wrap
    xaxis: { ...layout.xaxis, ...axis },
    yaxis: { ...layout.yaxis, ...axis },
    margin: { l: 8, r: 16, t: 28, b: 8 },
    hoverlabel: { bgcolor: v("--surface"), bordercolor: v("--line"), font: { color: v("--text") } },
  };
}

/** A make_chart figure (Plotly JSON), drawn live: hover, zoom, download. Plotly loads only here. */
export function Chart({ src, label }: { src: string; label: string }) {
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
        const [response, { default: Plotly }] = await Promise.all([fetch(src), import("plotly.js-dist-min")]);
        if (!response.ok) throw new Error(String(response.status));
        const figure: Figure = await response.json();
        if (stop) return;
        setTitle(String((figure.layout.title as { text?: string } | undefined)?.text ?? ""));
        const draw = () => Plotly.react(el, figure.data, themed(figure.layout), CONFIG);
        await draw();
        const theme = new MutationObserver(draw);
        theme.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
        const size = new ResizeObserver(() => Plotly.Plots.resize(el)); // the sources column can be resized
        size.observe(el);
        cleanup = () => {
          theme.disconnect();
          size.disconnect();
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
      <div ref={box} className={styles.noteChart} role="img" aria-label={title ? `${label} : ${title}` : label} />
    </figure>
  );
}
