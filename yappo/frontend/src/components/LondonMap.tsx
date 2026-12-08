import { memo, useEffect, useLayoutEffect, useMemo, useRef, type KeyboardEvent } from "react";
import { CAT_SVG, STAMP_SVG, VIEW, londonLayers, smooth, type Place } from "../art/london";
import { parrotInner } from "../art/parrot";
import { prefersReducedMotion } from "../lib/motion";
import type { PathNode } from "../types";

const INK = "#161B3D";
export interface MapStop {
  place: Place;
  node: PathNode;
}

/** Splits a short line into at most three lines for the SVG bubble. */
function wrap(text: string, max = 20) {
  const words = text.split(" ");
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    if ((line + " " + word).trim().length > max && line) {
      lines.push(line);
      line = word;
    } else line = (line + " " + word).trim();
  }
  if (line) lines.push(line);
  return lines.slice(0, 3);
}

const Layer = memo(function Layer({ html, className, view }: { html: string; className: string; view: string }) {
  return <svg className={className} viewBox={view} preserveAspectRatio="xMinYMin meet" aria-hidden dangerouslySetInnerHTML={{ __html: html }} />;
});

function NodeMark({ stop, onOpen }: { stop: MapStop; onOpen: (stop: MapStop) => void }) {
  const { place, node } = stop;
  const { x, y } = place;
  const [lx, ly] = place.lab;
  const st = node.status;
  const w = place.name.length * 5.7 + 16;
  const label = (fill: string, color: string) => (
    <g transform={`translate(${x + lx} ${y + ly})`}>
      <rect x={-w / 2} y={-10} width={w} height={20} rx={10} fill={fill} stroke={INK} strokeWidth={2.4} />
      <text y={3.6} textAnchor="middle" fontFamily="Onest" fontWeight={800} fontSize={10} fill={color}>{place.name}</text>
    </g>
  );
  const badge = (bx: number, by: number) => (
    <g transform={`translate(${bx} ${by})`}>
      <circle r={8} fill="#fff" stroke={INK} strokeWidth={2.4} />
      <text y={3.4} textAnchor="middle" fontFamily="Unbounded" fontWeight={800} fontSize={9} fill={INK}>{place.n}</text>
    </g>
  );
  const status = st === "done" ? "пройдено" : st === "current" ? "сейчас" : "закрыто";
  const onKey = (event: KeyboardEvent) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onOpen(stop);
    }
  };
  return (
    <g
      className={`lmap-node is-${st}`}
      role="button"
      tabIndex={0}
      aria-label={`${place.n}. ${place.name}: ${node.title}, ${status}`}
      onClick={() => onOpen(stop)}
      onKeyDown={onKey}
    >
      <circle cx={x} cy={y} r={30} fill="transparent" />
      {st === "done" && (
        <>
          <circle cx={x} cy={y + 4} r={15} fill="#3F8F14" stroke={INK} strokeWidth={3} />
          <circle cx={x} cy={y} r={15} fill="#79D13C" stroke={INK} strokeWidth={3} />
          <path d={`M${x - 6} ${y + 0.5} l4.6 4.6 l8 -9`} fill="none" stroke="#fff" strokeWidth={3.6} strokeLinecap="round" strokeLinejoin="round" />
          {badge(x - 13, y - 14)}
          {label("#fff", INK)}
        </>
      )}
      {st === "current" && (
        <>
          <circle className="lmap-ring" cx={x} cy={y} r={32} fill="none" stroke="#FFC22E" strokeWidth={3.4} strokeDasharray="3 8" strokeLinecap="round" />
          <circle cx={x} cy={y + 5} r={22} fill="#D18E00" stroke={INK} strokeWidth={3.4} />
          <circle cx={x} cy={y} r={22} fill="#FFC22E" stroke={INK} strokeWidth={3.4} />
          <path d={`M${x - 6} ${y - 9} L${x + 11} ${y} L${x - 6} ${y + 9}Z`} fill={INK} stroke={INK} strokeWidth={3} strokeLinejoin="round" />
          {badge(x - 18, y - 19)}
          {label("#FF6159", "#fff")}
        </>
      )}
      {st === "locked" && (
        <>
          <circle cx={x} cy={y + 3.5} r={13} fill="#3B4799" stroke={INK} strokeWidth={3} />
          <circle cx={x} cy={y} r={13} fill="#8C9AE6" stroke={INK} strokeWidth={3} />
          <rect x={x - 5} y={y - 1} width={10} height={8} rx={2} fill={INK} />
          <path d={`M${x - 3.2} ${y - 1} v-2.4 a3.2 3.2 0 0 1 6.4 0 v2.4`} fill="none" stroke={INK} strokeWidth={2.2} />
          {badge(x - 11, y - 12)}
          {label("#E6EAFF", "#3B4799")}
        </>
      )}
    </g>
  );
}

export function LondonMap({
  stops,
  night,
  bubble,
  onOpen,
  onFind,
  padTop = 64,
  padBottom = 150,
}: {
  stops: MapStop[];
  night: boolean;
  bubble: string;
  onOpen: (stop: MapStop) => void;
  onFind: (what: "cat" | "stamp") => void;
  padTop?: number;
  padBottom?: number;
}) {
  const box = useRef<HTMLDivElement>(null);
  const world = useRef<HTMLDivElement>(null);
  const ground = useRef<HTMLDivElement>(null);
  const state = useRef({ s0: 1, z: 1, tx: 0, ty: 0, cw: 390, ch: 600, moved: 0 });
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ d: number; z: number; mx: number; my: number } | null>(null);
  const still = prefersReducedMotion();
  const layers = londonLayers(night);
  const view = `${VIEW.x} ${VIEW.y} ${VIEW.w} ${VIEW.h}`;
  const current = stops.find((stop) => stop.node.status === "current") || null;

  const route = useMemo(() => {
    const pts = stops.map((stop) => [stop.place.x, stop.place.y]);
    const lastOpen = Math.max(0, ...stops.map((stop, index) => (stop.node.status === "locked" ? 0 : index)));
    return {
      done: pts.length > 1 && lastOpen > 0 ? smooth(pts.slice(0, lastOpen + 1)) : "",
      rest: pts.length > 1 ? smooth(pts.slice(lastOpen)) : "",
    };
  }, [stops]);

  function apply() {
    const st = state.current;
    const W = VIEW.w * st.s0 * st.z;
    const H = VIEW.h * st.s0 * st.z;
    const minX = Math.min(0, st.cw - W);
    const minY = Math.min(padTop, st.ch - H - padBottom);
    st.tx = Math.max(minX, Math.min(0, st.tx));
    st.ty = Math.max(minY, Math.min(padTop, st.ty));
    if (world.current) world.current.style.transform = `translate3d(${st.tx}px, ${st.ty}px, 0) scale(${st.z})`;
    if (ground.current && !still) {
      const cx = (minX + 0) / 2, cy = (minY + padTop) / 2;
      ground.current.style.transform = `translate3d(${((st.tx - cx) * 0.035).toFixed(2)}px, ${((st.ty - cy) * 0.035).toFixed(2)}px, 0)`;
    }
  }

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = () => {
      const st = state.current;
      st.cw = el.clientWidth;
      st.ch = el.clientHeight;
      st.s0 = st.cw / 390;
      if (world.current) {
        world.current.style.width = `${VIEW.w * st.s0}px`;
        world.current.style.height = `${VIEW.h * st.s0}px`;
      }
      const focus = current?.place || stops[0]?.place || { x: 195, y: 400 };
      st.tx = (VIEW.x - 0) * st.s0;
      st.ty = st.ch * 0.42 - (focus.y - VIEW.y) * st.s0;
      apply();
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [current?.place.id]);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      zoomAt(event.clientX, event.clientY, state.current.z * (event.deltaY < 0 ? 1.12 : 0.9));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  function zoomAt(clientX: number, clientY: number, next: number) {
    const st = state.current;
    const rect = box.current!.getBoundingClientRect();
    const z = Math.max(1, Math.min(2.2, next));
    const px = clientX - rect.left, py = clientY - rect.top;
    st.tx = px - ((px - st.tx) * z) / st.z;
    st.ty = py - ((py - st.ty) * z) / st.z;
    st.z = z;
    apply();
  }

  function onDown(event: React.PointerEvent) {
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size === 1) state.current.moved = 0;
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y), z: state.current.z, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
    }
  }
  function onMove(event: React.PointerEvent) {
    const prev = pointers.current.get(event.pointerId);
    if (!prev) return;
    const next = { x: event.clientX, y: event.clientY };
    pointers.current.set(event.pointerId, next);
    const st = state.current;
    if (pointers.current.size >= 2 && pinch.current) {
      const [a, b] = [...pointers.current.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      st.moved += 10;
      zoomAt(pinch.current.mx, pinch.current.my, (pinch.current.z * d) / pinch.current.d);
      return;
    }
    st.tx += next.x - prev.x;
    st.ty += next.y - prev.y;
    st.moved += Math.abs(next.x - prev.x) + Math.abs(next.y - prev.y);
    apply();
  }
  function onUp(event: React.PointerEvent) {
    pointers.current.delete(event.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
  }

  const parrot = useMemo(() => {
    if (!current) return null;
    const { x, y } = current.place;
    const size = 112;
    let px = x - size - 24;
    if (px < VIEW.x + 4) px = x + 30;
    const py = y - size + 14;
    const lines = wrap(bubble);
    const bw = Math.max(...lines.map((line) => line.length)) * 7.4 + 26;
    const bh = lines.length * 16 + 16;
    const bx = Math.max(VIEW.x + 8, Math.min(px + size / 2 - 40, 380 - bw));
    const by = py - bh - 8;
    return { px, py, size, lines, bw, bh, bx, by, tail: Math.min(bx + bw - 22, Math.max(bx + 22, px + size / 2)) };
  }, [current?.place.id, bubble]);

  return (
    <div
      ref={box}
      className="lmap"
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      onClickCapture={(event) => {
        if (state.current.moved > 10) {
          event.stopPropagation();
          event.preventDefault();
        }
      }}
    >
      <div ref={world} className="lmap-world">
        <div ref={ground} className="lmap-ground">
          <Layer html={layers.ground} className="lmap-svg" view={view} />
        </div>
        <svg className="lmap-svg" viewBox={view} preserveAspectRatio="xMinYMin meet">
          <g dangerouslySetInnerHTML={{ __html: layers.buildings }} />
          {route.rest && (
            <>
              <path d={route.rest} fill="none" stroke={INK} strokeWidth={9} strokeLinecap="round" />
              <path d={route.rest} fill="none" stroke="#DCE3FF" strokeWidth={4.5} strokeDasharray="1 10" strokeLinecap="round" />
            </>
          )}
          {route.done && (
            <>
              <path d={route.done} fill="none" stroke={INK} strokeWidth={13} strokeLinecap="round" />
              <path d={route.done} fill="none" stroke="#79D13C" strokeWidth={7} strokeLinecap="round" />
            </>
          )}
          <g className="lmap-find" role="button" tabIndex={0} aria-label="Кот на крыше" transform="translate(326 366)" onClick={() => onFind("cat")} dangerouslySetInnerHTML={{ __html: CAT_SVG }} />
          <g className="lmap-find" role="button" tabIndex={0} aria-label="Потерянная марка" transform="translate(204 548)" onClick={() => onFind("stamp")} dangerouslySetInnerHTML={{ __html: STAMP_SVG }} />
          {stops.map((stop) => (
            <NodeMark key={stop.place.id} stop={stop} onOpen={onOpen} />
          ))}
          {parrot && (
            <g className="lmap-buddy" pointerEvents="none">
              <svg x={parrot.px} y={parrot.py} width={parrot.size} height={parrot.size} viewBox="-16 8 280 282" dangerouslySetInnerHTML={{ __html: parrotInner("point") }} />
              <rect x={parrot.bx} y={parrot.by + 3} width={parrot.bw} height={parrot.bh} rx={16} fill={INK} />
              <rect x={parrot.bx} y={parrot.by} width={parrot.bw} height={parrot.bh} rx={16} fill="#fff" stroke={INK} strokeWidth={3} />
              <path d={`M${parrot.tail - 8} ${parrot.by + parrot.bh - 1.5} l8 11 l6 -11`} fill="#fff" stroke={INK} strokeWidth={3} strokeLinejoin="round" />
              <path d={`M${parrot.tail - 10} ${parrot.by + parrot.bh - 1.5} h18`} stroke="#fff" strokeWidth={3.5} />
              {parrot.lines.map((line, index) => (
                <text key={line} x={parrot.bx + 13} y={parrot.by + 21 + index * 16} fontFamily="Onest" fontWeight={800} fontSize={12.5} fill={INK}>{line}</text>
              ))}
            </g>
          )}
        </svg>
      </div>
    </div>
  );
}
