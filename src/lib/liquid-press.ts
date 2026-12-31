/**
 * 버튼의 "리퀴드 글래스" 움직임 — 올리면 살짝 부풀며 출렁이고, 누르면 커지면서 누른 자리에 빛이 들고,
 * 잡아끌면 고무줄처럼 조금 따라오며 늘어났다가, 놓으면 젤처럼 흔들리며 돌아온다. 배경이나 테두리가 있는 버튼은 눌린
 * 동안 유리 렌즈처럼 떠올라 보인다(가장자리 빛과 그림자). 평소의 모양·색은 바꾸지 않는다.
 * 운영체제의 "동작 줄이기" 설정과 상관없이 모든 방문자에게 움직인다(운영자 결정).
 *
 * 스프링 식과 수치는 Liquid Glass UI(https://github.com/bilalgursen/liquid-glass)를 옮겨 와 DOM 버튼에 맞게 줄인 것이다.
 *
 * MIT License — Copyright (c) 2026 Bilal Abdullah Gürşen
 * Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
 * documentation files (the "Software"), to deal in the Software without restriction, including without limitation the
 * rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit
 * persons to whom the Software is furnished to do so, subject to the following conditions: The above copyright notice and
 * this permission notice shall be included in all copies or substantial portions of the Software. THE SOFTWARE IS PROVIDED
 * "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR
 * ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN
 * CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
 */

export type Spring = { x: number; v: number };
export type SpringSpec = { omega: number; zeta: number };

const PRESS: SpringSpec = { omega: 16, zeta: 0.6 };
const WOBBLE_X: SpringSpec = { omega: 17, zeta: 0.42 };
const WOBBLE_Y: SpringSpec = { omega: 12, zeta: 0.34 };
const RELEASE: SpringSpec = { omega: (2 * Math.PI) / 0.5, zeta: 1 - 0.42 };
const LIGHT_IN: SpringSpec = { omega: (2 * Math.PI) / 0.24, zeta: 0.8 };
const LIGHT_OUT: SpringSpec = { omega: (2 * Math.PI) / 0.42, zeta: 1 };

const PRESS_SCALE = 1.08;
const HOVER_SCALE = 1.04;
const MAX_GROW_PX = 6;
/** 아무리 짧게 누르거나 톡 쳐도 이만큼은 눌린 모양을 보여 준다(ms). */
const MIN_PRESS_MS = 180;

/** 감쇠 스프링 한 걸음. 아직 움직이면 true. */
export function step(s: Spring, target: number, { omega, zeta }: SpringSpec, dt: number): boolean {
  const d = s.x - target;
  if (zeta > 0.9995) {
    const b = s.v + omega * d;
    const e = Math.exp(-omega * dt);
    s.x = target + (d + b * dt) * e;
    s.v = (s.v - omega * b * dt) * e;
  } else {
    const wd = omega * Math.sqrt(1 - zeta * zeta);
    const b = (s.v + zeta * omega * d) / wd;
    const e = Math.exp(-zeta * omega * dt);
    const cos = Math.cos(wd * dt);
    const sin = Math.sin(wd * dt);
    const x = (d * cos + b * sin) * e;
    s.x = target + x;
    s.v = e * wd * (b * cos - d * sin) - zeta * omega * x;
  }
  const size = Math.max(1, Math.abs(target));
  const settled = Math.abs(s.x - target) < 5e-4 * size && Math.abs(s.v) < 0.005 * size;
  if (settled) {
    s.x = target;
    s.v = 0;
  }
  return !settled;
}

/** 고무줄: 조금 끌면 거의 그대로 따라오고, 멀리 끌수록 limit에 가까워질 뿐 넘지 않는다. */
function rubberBand(offset: number, limit: number): number {
  if (!(limit > 0)) return 0;
  return Math.sign(offset) * limit * (1 - 1 / ((Math.abs(offset) * 0.55) / limit + 1));
}

type Drag = { id: number; startX: number; startY: number; nowX: number; nowY: number; cx: number; cy: number };

type State = {
  w: number;
  h: number;
  big: boolean;
  lit: boolean;
  /** 눌린 동안 유리 렌즈의 가장자리를 입힐 버튼인지. */
  rim: boolean;
  ownShadow: string;
  hover: boolean;
  drag: Drag | null;
  pulseUntil: number;
  scale: Spring;
  gx: Spring;
  gy: Spring;
  px: Spring;
  py: Spring;
  light: Spring;
  lightAt: { x: number; y: number };
  ownTransform: string;
  saved: { transform: string; transition: string; backgroundImage: string; boxShadow: string };
};

const SELECTOR = "button, [role='button'], summary, input[type='button'], input[type='submit'], select, a";

/** 눌린 정도(a: 0~1)에 따른 유리 렌즈의 가장자리와 그림자. */
function glassRim(a: number, dark: boolean): string {
  return dark
    ? `inset 0 1px 2px rgba(255,255,255,${0.5 * a}), inset 0 -2px 6px rgba(255,255,255,${0.12 * a}), 0 6px 16px rgba(0,0,0,${0.55 * a})`
    : `0 0 0 0.5px rgba(0,0,0,${0.2 * a}), 0 6px 16px rgba(0,0,0,${0.22 * a}), inset 0 1px 2px rgba(255,255,255,${0.95 * a}), inset 0 -2px 6px rgba(120,120,150,${0.22 * a})`;
}

function isDisabled(el: Element) {
  return el.matches(":disabled, [aria-disabled='true']") || el.closest("[data-no-liquid], [contenteditable='true']") !== null;
}

/** 글 속에 섞인 링크(display: inline)는 움직이지 않는다. */
function findTarget(node: EventTarget | null): HTMLElement | null {
  if (!(node instanceof Element)) return null;
  const el = node.closest<HTMLElement>(SELECTOR);
  if (!el || isDisabled(el)) return null;
  const style = getComputedStyle(el);
  if (style.display === "inline") return null;
  return el;
}

export function startLiquidPress(): () => void {
  const states = new Map<HTMLElement, State>();
  let frame = 0;
  let last = 0;

  const stateOf = (el: HTMLElement): State => {
    const found = states.get(el);
    if (found) return found;
    const style = getComputedStyle(el);
    const w = Math.max(el.offsetWidth, 1);
    const h = Math.max(el.offsetHeight, 1);
    // 전환 버튼은 따로 렌즈가 뜨므로(liquid-slider.ts) 빛과 가장자리를 입히지 않는다 — 입히면 렌즈에 그대로 복사된다.
    const slides = el.closest("[data-liquid-slider]") !== null;
    const filled = style.backgroundColor !== "rgba(0, 0, 0, 0)" || style.backgroundImage !== "none" || parseFloat(style.borderTopWidth) > 0;
    const s: State = {
      w,
      h,
      big: w > 360 || h > 96,
      lit: !slides && style.backgroundImage === "none",
      rim: !slides && filled,
      ownShadow: style.boxShadow === "none" ? "" : style.boxShadow,
      hover: false,
      drag: null,
      pulseUntil: 0,
      scale: { x: 1, v: 0 },
      gx: { x: 0, v: 0 },
      gy: { x: 0, v: 0 },
      px: { x: 0, v: 0 },
      py: { x: 0, v: 0 },
      light: { x: 0, v: 0 },
      lightAt: { x: w / 2, y: h / 2 },
      ownTransform: style.transform === "none" ? "" : style.transform,
      saved: {
        transform: el.style.transform,
        transition: el.style.transitionProperty,
        backgroundImage: el.style.backgroundImage,
        boxShadow: el.style.boxShadow,
      },
    };
    // CSS transition이 transform(과 렌즈 그림자)까지 잡고 있으면 매 프레임 값이 늦게 따라와 출렁임이 뭉개진다.
    el.style.transitionProperty = `color, background-color, border-color, opacity${s.rim ? "" : ", box-shadow"}`;
    states.set(el, s);
    return s;
  };

  const restore = (el: HTMLElement, s: State) => {
    el.style.transform = s.saved.transform;
    el.style.transitionProperty = s.saved.transition;
    el.style.backgroundImage = s.saved.backgroundImage;
    el.style.boxShadow = s.saved.boxShadow;
    states.delete(el);
  };

  /** 한 버튼을 한 프레임 진행. 더 그릴 것이 있으면 true. */
  const advance = (el: HTMLElement, s: State, now: number, dt: number): boolean => {
    const pulsing = s.pulseUntil > now;
    const down = !!s.drag || pulsing;
    const hover = s.hover && !s.big;
    const maxScale = 1 + (2 * MAX_GROW_PX) / s.w;
    const target = down ? Math.min(s.big ? 1.02 : PRESS_SCALE, maxScale) : hover ? Math.min(HOVER_SCALE, maxScale) : 1;

    // 잡아끌기: 작은 버튼은 누른 지점부터, 큰 버튼은 가장자리를 벗어난 만큼 따라온다.
    let tx = 0;
    let ty = 0;
    const size = Math.max(s.w, s.h);
    if (s.drag && !s.big) {
      const small = size <= 72;
      const d = s.drag;
      const dx = small ? d.nowX - d.startX : d.nowX - Math.min(Math.max(d.nowX, d.cx - s.w / 2), d.cx + s.w / 2);
      const dy = small ? d.nowY - d.startY : d.nowY - Math.min(Math.max(d.nowY, d.cy - s.h / 2), d.cy + s.h / 2);
      const limit = small ? 4 + 0.15 * size : Math.min(10, 3 + 0.04 * size);
      tx = rubberBand(dx, limit);
      ty = rubberBand(dy, limit);
    }
    const follow: SpringSpec = s.drag ? { omega: (2 * Math.PI) / (0.18 + 0.0005 * size), zeta: 1 } : RELEASE;
    const wobbleTarget = down || hover ? 1 : 0;

    let moving = step(s.scale, target, PRESS, dt);
    moving = step(s.gx, wobbleTarget, WOBBLE_X, dt) || moving;
    moving = step(s.gy, wobbleTarget, WOBBLE_Y, dt) || moving;
    moving = step(s.px, tx, follow, dt) || moving;
    moving = step(s.py, ty, follow, dt) || moving;
    moving = step(s.light, down ? 1 : 0, down ? LIGHT_IN : LIGHT_OUT, dt) || moving;

    const most = size <= 72 ? 0.2 : 0.12;
    const stretch = (p: Spring, length: number) => Math.min(most, (0.5 * Math.abs(p.x)) / length + 7e-5 * Math.abs(p.v));
    const kx = stretch(s.px, s.w);
    const ky = stretch(s.py, s.h);
    // 가로·세로 스프링의 박자가 달라 생기는 차이가 "물방울" 출렁임이다. 넓은 버튼은 px 기준으로 줄인다.
    const wobble = (s.gx.x - s.gy.x) * (s.big ? 0 : Math.min(0.08, 10 / s.w));
    let sx = (s.scale.x * (1 + wobble) * (1 + kx)) / Math.sqrt(1 + ky);
    let sy = (s.scale.x * (1 - wobble) * (1 + ky)) / Math.sqrt(1 + kx);
    // 올려두기만 한 동안에는 원래 크기보다 작아지지 않게 — 가장자리에서 hover가 깜빡이는 것을 막는다.
    if (hover && !s.drag) {
      sx = Math.max(sx, 1);
      sy = Math.max(sy, 1);
    }
    el.style.transform = `${s.ownTransform} translate(${s.px.x.toFixed(2)}px, ${s.py.x.toFixed(2)}px) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`.trim();

    if (s.rim) {
      el.style.boxShadow =
        s.light.x > 0.01
          ? [s.ownShadow, glassRim(Math.min(1, s.light.x), document.documentElement.classList.contains("dark"))].filter(Boolean).join(", ")
          : s.saved.boxShadow;
    }

    if (s.lit) {
      if (s.light.x > 0.01) {
        const strength = document.documentElement.classList.contains("dark") ? 0.16 : 0.3;
        const radius = Math.min(180, Math.max(36, 0.9 * size));
        el.style.backgroundImage = `radial-gradient(circle ${radius}px at ${s.lightAt.x}px ${s.lightAt.y}px, rgba(255,255,255,${(strength * Math.min(1.2, s.light.x)).toFixed(3)}), transparent)`;
      } else {
        el.style.backgroundImage = s.saved.backgroundImage;
      }
    }

    if (!moving && !down && !hover) restore(el, s);
    return moving || pulsing;
  };

  const tick = (now: number) => {
    const dt = Math.min(1 / 30, Math.max(0, (now - last) / 1000));
    last = now;
    let again = false;
    for (const [el, s] of states) {
      if (!el.isConnected) states.delete(el);
      else again = advance(el, s, now, dt) || again;
    }
    frame = again ? requestAnimationFrame(tick) : 0;
  };

  const wake = () => {
    if (frame) return;
    last = performance.now();
    frame = requestAnimationFrame(tick);
  };

  const onDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    const el = findTarget(e.target);
    if (!el) return;
    const s = stateOf(el);
    const r = el.getBoundingClientRect();
    s.pulseUntil = performance.now() + MIN_PRESS_MS;
    s.lightAt = { x: Math.round(e.clientX - r.left), y: Math.round(e.clientY - r.top) };
    // 선택 목록(select)은 펼쳐진 목록이 pointerup을 가져가므로 잡아끌기를 시작하지 않는다.
    if (el.tagName === "SELECT") {
      wake();
      return;
    }
    s.drag = {
      id: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      nowX: e.clientX,
      nowY: e.clientY,
      cx: r.left + r.width / 2,
      cy: r.top + r.height / 2,
    };
    wake();
  };

  const onMove = (e: PointerEvent) => {
    for (const s of states.values()) {
      if (s.drag?.id !== e.pointerId) continue;
      // 빛은 손가락을 따라간다.
      s.lightAt = {
        x: Math.round(e.clientX - (s.drag.cx - s.w / 2)),
        y: Math.round(e.clientY - (s.drag.cy - s.h / 2)),
      };
      s.drag.nowX = e.clientX;
      s.drag.nowY = e.clientY;
      wake();
    }
  };

  const onUp = (e: PointerEvent) => {
    for (const s of states.values()) {
      if (s.drag?.id !== e.pointerId) continue;
      s.drag = null;
      // 화면을 밀다가 취소된 손짓은 누른 것으로 치지 않는다.
      if (e.type === "pointercancel") s.pulseUntil = 0;
      wake();
    }
  };

  const onOver = (e: PointerEvent) => {
    if (e.pointerType !== "mouse") return;
    const el = findTarget(e.target);
    if (!el) return;
    const s = stateOf(el);
    if (s.hover) return;
    s.hover = true;
    wake();
  };

  const onOut = (e: PointerEvent) => {
    for (const [el, s] of states) {
      if (!s.hover || (e.relatedTarget instanceof Node && el.contains(e.relatedTarget))) continue;
      if (!(e.target instanceof Node) || !el.contains(e.target)) continue;
      s.hover = false;
      wake();
    }
  };

  const onKey = (e: KeyboardEvent) => {
    if ((e.key !== "Enter" && e.key !== " ") || e.repeat) return;
    const el = findTarget(e.target);
    if (!el || el !== e.target) return;
    stateOf(el).pulseUntil = performance.now() + MIN_PRESS_MS;
    wake();
  };

  const options = { passive: true, capture: true } as const;
  window.addEventListener("pointerdown", onDown, options);
  window.addEventListener("pointermove", onMove, options);
  window.addEventListener("pointerup", onUp, options);
  window.addEventListener("pointercancel", onUp, options);
  window.addEventListener("pointerover", onOver, options);
  window.addEventListener("pointerout", onOut, options);
  window.addEventListener("keydown", onKey, options);

  return () => {
    window.removeEventListener("pointerdown", onDown, options);
    window.removeEventListener("pointermove", onMove, options);
    window.removeEventListener("pointerup", onUp, options);
    window.removeEventListener("pointercancel", onUp, options);
    window.removeEventListener("pointerover", onOver, options);
    window.removeEventListener("pointerout", onOut, options);
    window.removeEventListener("keydown", onKey, options);
    cancelAnimationFrame(frame);
    for (const [el, s] of states) restore(el, s);
  };
}
