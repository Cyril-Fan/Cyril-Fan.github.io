import { getRelativeLocaleUrl } from 'astro:i18n'

/** Match the site's slashless navigation, leaving the root and escaped segments intact. */
export function getLocalizedUrl(locale: string | undefined, path: string) {
  return getRelativeLocaleUrl(locale || 'zh', path).replace(/\/$/, '') || '/'
}

export function otherLanguageUrl(pathname: string, english: boolean) {
  const path = english ? pathname.replace(/^\/en(?=\/|$)/, '') || '/' : pathname
  // GitHub Pages serves the same 404 document in both locales.
  return getLocalizedUrl(english ? 'zh' : 'en', /^\/404(?:\.html)?\/?$/.test(path) ? '/' : path)
}
