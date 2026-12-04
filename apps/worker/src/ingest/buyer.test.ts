import { describe, expect, it } from 'vitest';
import { normalizeBuyerName } from './buyer.js';

describe('normalizeBuyerName', () => {
  it.each([
    ['Stadt Wien', 'stadt wien'],
    ['  Stadt   Wien  ', 'stadt wien'],
    ['STADT WIEN', 'stadt wien'],
    ['Berliner Feuerwehr GmbH', 'berliner feuerwehr'],
    ['Berliner Feuerwehr G.m.b.H.', 'berliner feuerwehr'],
    ['Mustermann GmbH & Co. KG', 'mustermann'],
    ['Gemeente Utrecht B.V.', 'gemeente utrecht'],
    ['Acme Ltd.', 'acme'],
    ['Acme S.A.S.', 'acme'],
    ['Region Skåne AB', 'region skane'],
    ['Polska Sp. z o.o.', 'polska'],
    ['ÖBB-Business Competence Center GmbH', 'obb business competence center'],
    ['Ministère de l’Intérieur', 'ministere de l interieur'],
  ])('normalizes %s', (input, expected) => {
    expect(normalizeBuyerName(input)).toBe(expected);
  });

  it('gives the same result for spelling variants of one buyer', () => {
    expect(normalizeBuyerName('Berliner Feuerwehr')).toBe(
      normalizeBuyerName('berliner  feuerwehr GmbH'),
    );
  });

  it('does not strip a legal suffix that is the whole name', () => {
    expect(normalizeBuyerName('AG')).toBe('ag');
  });

  it('keeps tokens that only contain a suffix as a substring', () => {
    expect(normalizeBuyerName('Basel Agency')).toBe('basel agency');
  });
});
