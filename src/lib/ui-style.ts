// 화면 스타일(기본 / 리퀴드 글래스). 계정(user_metadata)에 저장해서 어느 기기에서든 유지된다.
export const UI_STYLE_KEY = "poroom_ui_style";

export type UiStyle = "default" | "glass";

export function uiStyleOf(metadata: Record<string, unknown> | undefined): UiStyle {
  return metadata?.[UI_STYLE_KEY] === "glass" ? "glass" : "default";
}
