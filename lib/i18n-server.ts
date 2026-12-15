import { cookies } from "next/headers";
import { LOCALE_COOKIE, createT, defaultLocale, dictionaries, isLocale, type Locale } from "@/lib/i18n";

export async function getLocale(): Promise<Locale> {
  const value = (await cookies()).get(LOCALE_COOKIE)?.value;
  return isLocale(value) ? value : defaultLocale;
}

export async function getT() {
  const locale = await getLocale();
  return { locale, t: createT(dictionaries[locale]), messages: dictionaries[locale] };
}
