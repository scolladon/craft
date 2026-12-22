/**
 * `user-doctrine` — the publishable rules of a user-level doctrine file. The file
 * is private: only its marked lines are read as rules, and a marked line that may
 * not be published is reported by its number alone, never by its text.
 */

import { isPublicPhrase } from './public-phrase.js';
import { unfencedLines } from './unfenced-lines.js';

const PUBLIC_MARK = 'PUBLIC: ';

/**
 * @param {string} content
 * @returns {{ rules: string[], refused: number[] }} `refused` holds 1-based line numbers
 */
export function parsePublicRules(content) {
  const marked = unfencedLines(content)
    .filter(({ text }) => text.startsWith(PUBLIC_MARK))
    .map(({ text, line }) => ({ rule: text.slice(PUBLIC_MARK.length), line }));
  return {
    rules: marked.filter(({ rule }) => isPublicPhrase(rule)).map(({ rule }) => rule),
    refused: marked.filter(({ rule }) => !isPublicPhrase(rule)).map(({ line }) => line),
  };
}
