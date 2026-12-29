/*
 * Immutable UI dictionaries shipped with the site.
 *
 * Every file in src/locales is a fixed dictionary of interface strings
 * (buttons, menus, bars...). The panel only reads them: adding a language
 * means loading the file that already exists for it — never editing it.
 */
const modules = import.meta.glob('../locales/*.json', { eager: true });

function countKeys(node) {
  if (!node || typeof node !== 'object') return 0;
  return Object.values(node).reduce(
    (total, value) => total + (value && typeof value === 'object' ? countKeys(value) : 1),
    0
  );
}

function flatten(node, prefix = '', out = []) {
  if (!node || typeof node !== 'object') return out;
  Object.entries(node).forEach(([key, value]) => {
    const path = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === 'object') flatten(value, path, out);
    else out.push({ key: path, text: String(value) });
  });
  return out;
}

const DICTIONARIES = Object.entries(modules)
  .map(([path, mod]) => {
    const file = path.split('/').pop().replace(/\.json$/i, '');
    const dict = mod?.default || mod || {};
    return { file, code: file.split('-')[0].toLowerCase(), keys: countKeys(dict), dict };
  })
  .filter((item) => item.keys > 0)
  .sort((a, b) => a.file.localeCompare(b.file));

function find(languageCode) {
  const code = String(languageCode || '').toLowerCase();
  if (!code) return null;
  return (
    DICTIONARIES.find((item) => item.file.toLowerCase() === code) ||
    DICTIONARIES.find((item) => item.code === code) ||
    null
  );
}

/* Languages that ship an immutable dictionary (pt-BR, en, es...). */
export function dictionaryLocales() {
  return DICTIONARIES.map(({ file, code, keys }) => ({ file, code, keys }));
}

/* Dictionary of a language code ('pt' -> pt-BR.json). */
export function dictionaryFor(languageCode) {
  const found = find(languageCode);
  return found ? found.dict : null;
}

export function dictionarySummary(languageCode) {
  const found = find(languageCode);
  return found
    ? { available: true, file: found.file, keys: found.keys }
    : { available: false, file: '', keys: 0 };
}

export function dictionarySample(languageCode, limit = 6) {
  const found = find(languageCode);
  if (!found) return [];
  return flatten(found.dict).slice(0, limit);
}

export function dictionaryLocaleTag(languageCode) {
  const found = find(languageCode);
  return found ? found.file : '';
}