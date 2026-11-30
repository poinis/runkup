// โหมดสี: ผู้ใช้เลือกเองได้ (light/dark) หรือตามระบบ; เก็บใน cookie เพื่อให้ SSR ตรงกับที่เห็นตั้งแต่ paint แรก
export const THEME_COOKIE = "rk_theme";
export type ThemePref = "light" | "dark" | "system";
export const THEME_MAX_AGE = 60 * 60 * 24 * 365;
