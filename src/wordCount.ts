import { wordCount, type Locale } from './i18n';

// A newline is a word boundary in both languages. Cache the count of each
// unchanged line, retaining only the current text in each of the two languages.
export class NoteWordCounter {
  private cache = new Map<Locale, { text: string; total: number; lines: Map<string, number> }>();
  count(text: string, locale: Locale) {
    const previous = this.cache.get(locale);
    if (previous?.text === text) return previous.total;
    const lines = new Map<string, number>();
    let total = 0;
    for (const line of text.split('\n')) {
      let count = lines.get(line) ?? previous?.lines.get(line);
      if (count === undefined) count = wordCount(line, locale);
      lines.set(line, count); total += count;
    }
    this.cache.set(locale, { text, total, lines });
    return total;
  }
}
