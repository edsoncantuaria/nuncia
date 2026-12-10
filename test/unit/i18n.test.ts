import { describe, expect, it } from 'vitest';
import { CATALOGS } from '../../src/client/i18n';

const placeholders = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();

describe('catalogues', () => {
  it.each(['pt', 'es'] as const)('%s has every key with the same placeholders', (lang) => {
    for (const [key, text] of Object.entries(CATALOGS.en)) {
      const translated = CATALOGS[lang][key as keyof typeof CATALOGS.en];
      expect(translated, key).toBeTruthy();
      expect(placeholders(translated), key).toEqual(placeholders(text));
    }
  });
});
