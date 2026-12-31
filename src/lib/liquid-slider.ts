/**
 * 전환 버튼의 "리퀴드 글래스" 움직임 — 누르면 선택 표시(손잡이)가 투명한 유리 렌즈로 떠오르고, 새 자리로 미끄러지며
 * 속도만큼 늘어났다가, 도착하면 원래 모양으로 내려앉는다.
 *
 * 쓰는 법: 버튼 묶음(또는 스위치 버튼)에 data-liquid-slider, 선택된 칸에 data-on을 붙인다. 손잡이가 따로 있는
 * 스위치는 손잡이에 data-liquid-thumb을 붙인다. 움직이는 동안에는 진짜 표시를 감추고(data-liquid-hidden, globals.css)
 * body에 붙인 복사본을 움직이므로, 화면을 그리는 쪽 코드는 그대로다.
 *
 * 움직임의 모양은 Liquid Glass UI(https://github.com/bilalgursen/liquid-glass, MIT License, Copyright (c) 2026
 * Bilal Abdullah Gürşen)의 Switch·Tab Bar를 참고해 DOM에 맞게 줄였다. 허가 조건 전문은 liquid-press.ts에 있다.
 */

import { step, type Spring, type SpringSpec } from "./liquid-press";

const MOVE: SpringSpec = { omega: (2 * Math.PI) / 0.42, zeta: 0.72 };
const SIZE: SpringSpec = { omega: (2 * Math.PI) / 0.28, zeta: 1 };
const RISE: SpringSpec = { omega: (2 * Math.PI) / 0.22, zeta: 1 };
const FALL: SpringSpec = { omega: (2 * Math.PI) / 0.4, zeta: 0.6 };
/** 아무리 짧게 눌러도 이만큼은 떠 있는다(ms). */
const HANG_MS = 200;
/** 누른 뒤 화면이 새 선택을 그릴 때까지 기다리는 시간(ms) — 방 탭처럼 서버를 다녀오는 경우가 있다. */
const WAIT_MS = 700;

const GROUP = "[data-liquid-slider]";
const THUMB = "[data-liquid-thumb], [data-on]";

type Slide = {
  proxy: HTMLDivElement;
  fill: HTMLSpanElement;
  glass: HTMLSpanElement;
  thumb: HTMLElement;
  look: string;
  /** 중심과 크기 — 묶음의 왼쪽 위를 기준으로 해서 화면이 밀려도 따라간다. */
  x: Spring;
  y: Spring;
  w: Spring;
  h: Spring;
  lift: Spring;
  pressed: boolean;
  liftUntil: number;
  keepUntil: number;
};

export function startLiquidSlider(): () => void {
  const slides = new Map<HTMLElement, Slide>();
  let frame = 0;
  let last = 0;

  const thumbOf = (group: HTMLElement) => group.querySelector<HTMLElement>(THUMB);

  const measure = (group: HTMLElement, thumb: HTMLElement) => {
    const g = group.getBoundingClientRect();
    const r = thumb.getBoundingClientRect();
    return { left: g.left, top: g.top, x: r.left + r.width / 2 - g.left, y: r.top + r.height / 2 - g.top, w: r.width, h: r.height };
  };

  /**
   * 배경이 채워진 선택 표시는 글자를 덮으므로 복사본에도 글자를 같은 자리에 넣는다(안 넣으면 도착 직후 빈 칸으로 보인다).
   * 밑줄처럼 비쳐 보이는 표시는 진짜 글자가 그대로 보이므로 넣지 않는다.
   */
  const copyLabel = (fill: HTMLSpanElement, style: CSSStyleDeclaration, thumb: HTMLElement) => {
    // 스위치 손잡이(data-liquid-thumb)는 안에 든 아이콘을 그대로 옮긴다.
    if (thumb.hasAttribute("data-liquid-thumb")) {
      fill.innerHTML = thumb.innerHTML;
      return;
    }
    const filled = style.backgroundColor !== "rgba(0, 0, 0, 0)" || style.backgroundImage !== "none";
    if (!filled) {
      fill.innerHTML = "";
      return;
    }
    const flex = style.display.includes("flex");
    // 일반 버튼 글자는 한 덩어리로 감싸야 띄어쓰기가 유지된다.
    fill.innerHTML = flex ? thumb.innerHTML : `<span>${thumb.innerHTML}</span>`;
    const to = fill.style;
    to.fontFamily = style.fontFamily;
    to.fontWeight = style.fontWeight;
    to.letterSpacing = style.letterSpacing;
    to.lineHeight = style.lineHeight;
    to.whiteSpace = "nowrap";
    to.padding = style.padding;
    to.gap = flex ? style.gap : "normal";
    to.justifyContent = flex ? style.justifyContent : style.textAlign === "center" ? "center" : "flex-start";
  };

  /** 진짜 손잡이의 생김새를 복사본에 옮긴다. */
  const copyLook = (slide: Slide, thumb: HTMLElement) => {
    thumb.removeAttribute("data-liquid-hidden");
    const style = getComputedStyle(thumb);
    const fill = slide.fill.style;
    fill.backgroundColor = style.backgroundColor;
    fill.backgroundImage = style.backgroundImage;
    for (const side of ["Top", "Right", "Bottom", "Left"] as const) {
      fill[`border${side}`] = `${style[`border${side}Width`]} ${style[`border${side}Style`]} ${style[`border${side}Color`]}`;
    }
    fill.boxShadow = style.boxShadow;
    fill.color = style.color;
    fill.fontSize = style.fontSize;
    const radius = style.borderRadius;
    slide.fill.style.borderRadius = radius;
    // 밑줄 탭처럼 모서리가 없는 표시는 유리만 알약 모양으로.
    slide.glass.style.borderRadius = parseFloat(radius) > 0 ? radius : "999px";
    copyLabel(slide.fill, style, thumb);
    thumb.setAttribute("data-liquid-hidden", "");
    slide.thumb = thumb;
    slide.look = thumb.className;
  };

  const create = (group: HTMLElement): Slide | null => {
    const thumb = thumbOf(group);
    if (!thumb) return null;
    const m = measure(group, thumb);
    if (m.w === 0) return null;
    const proxy = document.createElement("div");
    proxy.className = "liquid-thumb";
    proxy.setAttribute("aria-hidden", "true");
    const fill = document.createElement("span");
    fill.className = "liquid-thumb-fill";
    const glass = document.createElement("span");
    glass.className = "liquid-thumb-glass";
    proxy.append(fill, glass);
    document.body.append(proxy);
    const slide: Slide = {
      proxy,
      fill,
      glass,
      thumb,
      look: "",
      x: { x: m.x, v: 0 },
      y: { x: m.y, v: 0 },
      w: { x: m.w, v: 0 },
      h: { x: m.h, v: 0 },
      lift: { x: 0, v: 0 },
      pressed: false,
      liftUntil: 0,
      keepUntil: 0,
    };
    copyLook(slide, thumb);
    slides.set(group, slide);
    draw(slide, m);
    return slide;
  };

  const remove = (group: HTMLElement, slide: Slide) => {
    slide.thumb.removeAttribute("data-liquid-hidden");
    slide.proxy.remove();
    slides.delete(group);
  };

  const draw = (slide: Slide, at: { left: number; top: number }) => {
    const lift = Math.max(0, slide.lift.x);
    const small = slide.h.x <= 16;
    // 떠오르면 렌즈가 손잡이보다 커진다. 작은 스위치 손잡이는 비율로.
    const w = slide.w.x + lift * (small ? slide.w.x * 0.9 : 10);
    const h = slide.h.x + lift * (small ? slide.h.x * 0.7 : 8);
    // 빠르게 갈수록 가는 쪽으로 늘어나고 옆은 얇아진다.
    const fast = (v: number, size: number) => 1 + Math.min(0.35, Math.abs(v) / (Math.max(size, 12) * 28));
    const sx = fast(slide.x.v, slide.w.x);
    const sy = fast(slide.y.v, slide.h.x);
    const style = slide.proxy.style;
    style.width = `${w.toFixed(2)}px`;
    style.height = `${h.toFixed(2)}px`;
    style.transform = `translate(${(at.left + slide.x.x - w / 2).toFixed(2)}px, ${(at.top + slide.y.x - h / 2).toFixed(2)}px) scale(${(sx / Math.sqrt(sy)).toFixed(4)}, ${(sy / Math.sqrt(sx)).toFixed(4)})`;
    slide.fill.style.opacity = String(1 - 0.7 * Math.min(1, lift));
    slide.glass.style.opacity = String(Math.min(1, lift));
  };

  /** 한 묶음을 한 프레임 진행. 더 그릴 것이 있으면 true. */
  const advance = (group: HTMLElement, slide: Slide, now: number, dt: number): boolean => {
    const thumb = group.isConnected ? thumbOf(group) : null;
    if (!thumb) {
      remove(group, slide);
      return false;
    }
    if (thumb !== slide.thumb || thumb.className !== slide.look) {
      slide.thumb.removeAttribute("data-liquid-hidden");
      copyLook(slide, thumb);
    }
    const m = measure(group, thumb);
    if (m.w === 0) {
      remove(group, slide);
      return false;
    }
    const far = Math.hypot(m.x - slide.x.x, m.y - slide.y.x) > 3;
    const up = slide.pressed || slide.liftUntil > now || far;

    let moving = step(slide.x, m.x, MOVE, dt);
    moving = step(slide.y, m.y, MOVE, dt) || moving;
    moving = step(slide.w, m.w, SIZE, dt) || moving;
    moving = step(slide.h, m.h, SIZE, dt) || moving;
    moving = step(slide.lift, up ? 1 : 0, up ? RISE : FALL, dt) || moving;
    draw(slide, m);

    if (!moving && !up && slide.keepUntil <= now) {
      remove(group, slide);
      return false;
    }
    return true;
  };

  const tick = (now: number) => {
    const dt = Math.min(1 / 30, Math.max(0, (now - last) / 1000));
    last = now;
    let again = false;
    for (const [group, slide] of slides) again = advance(group, slide, now, dt) || again;
    frame = again ? requestAnimationFrame(tick) : 0;
  };

  const wake = () => {
    if (frame) return;
    last = performance.now();
    frame = requestAnimationFrame(tick);
  };

  /** 눌린 곳이 전환 버튼 묶음 안의 (쓸 수 있는) 버튼이면 그 묶음의 상태를 돌려준다. */
  const slideAt = (target: EventTarget | null): Slide | null => {
    if (!(target instanceof Element)) return null;
    const button = target.closest("button, a, [role='tab']");
    const group = button?.closest<HTMLElement>(GROUP);
    if (!button || !group || button.matches(":disabled")) return null;
    return slides.get(group) ?? create(group);
  };

  const onDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    const slide = slideAt(e.target);
    if (!slide) return;
    slide.pressed = true;
    slide.liftUntil = performance.now() + HANG_MS;
    wake();
  };

  const onUp = () => {
    for (const slide of slides.values()) {
      if (!slide.pressed) continue;
      slide.pressed = false;
      slide.keepUntil = performance.now() + WAIT_MS;
    }
    wake();
  };

  // 키보드로 눌러도 click은 온다. 화면이 바뀌기 전(capture)에 지금 자리를 잡아 둔다.
  const onClick = (e: MouseEvent) => {
    const slide = slideAt(e.target);
    if (!slide) return;
    const now = performance.now();
    slide.liftUntil = now + HANG_MS;
    slide.keepUntil = now + WAIT_MS;
    wake();
  };

  window.addEventListener("pointerdown", onDown, true);
  window.addEventListener("pointerup", onUp, true);
  window.addEventListener("pointercancel", onUp, true);
  window.addEventListener("click", onClick, true);

  return () => {
    window.removeEventListener("pointerdown", onDown, true);
    window.removeEventListener("pointerup", onUp, true);
    window.removeEventListener("pointercancel", onUp, true);
    window.removeEventListener("click", onClick, true);
    cancelAnimationFrame(frame);
    for (const [group, slide] of slides) remove(group, slide);
  };
}
