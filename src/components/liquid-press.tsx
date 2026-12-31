"use client";

import { useEffect } from "react";
import { startLiquidPress } from "@/lib/liquid-press";
import { startLiquidSlider } from "@/lib/liquid-slider";

// 사이트 전역의 버튼에 누르기·끌기 움직임을 입힌다(src/lib/liquid-press.ts). 특정 요소를 빼려면 data-no-liquid를 붙인다.
export function LiquidPress() {
  useEffect(() => startLiquidPress(), []);
  // 전환 버튼의 손잡이가 유리 렌즈가 되어 미끄러지는 움직임(src/lib/liquid-slider.ts).
  useEffect(() => startLiquidSlider(), []);
  return null;
}
