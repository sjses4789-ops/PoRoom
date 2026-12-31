"use client";

import { useEffect } from "react";

// 리퀴드 글래스: 포인터가 올라간 유리판에 위치를 알려 주어 가장자리 빛이 따라다니게 한다.
export function GlassLight() {
  useEffect(() => {
    const move = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || !(e.target instanceof Element)) return;
      const pane = e.target.closest<HTMLElement>(
        'section.rounded-lg, div.rounded-lg.border, div.rounded-sm.border, div.rounded-xl.border, a.rounded-lg.border, li.border'
      );
      if (!pane) return;
      const rect = pane.getBoundingClientRect();
      pane.style.setProperty("--mx", `${e.clientX - rect.left}px`);
      pane.style.setProperty("--my", `${e.clientY - rect.top}px`);
    };
    window.addEventListener("pointermove", move, { passive: true });
    return () => window.removeEventListener("pointermove", move);
  }, []);

  return null;
}
