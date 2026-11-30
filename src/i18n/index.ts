import { th, type Messages } from "./th";

const locales: Record<string, Messages> = { th };
export const defaultLocale = "th";

export function getMessages(locale: string = defaultLocale): Messages {
  return locales[locale] ?? th;
}
