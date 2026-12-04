import { describe, expect, it } from 'vitest';
import { checkNumbers, extractNumbers } from './numbers-check';

describe('extractNumbers', () => {
  it('normalizes thousand separators and decimal marks across locales', () => {
    expect(extractNumbers('Wert 1.250.000,50 EUR')).toEqual(
      extractNumbers('Value 1,250,000.50 EUR'),
    );
    expect(extractNumbers('10 000 Stück')).toEqual(extractNumbers('10,000 pieces'));
  });

  it('keeps separate numbers apart', () => {
    expect([...extractNumbers('in 2026 there are 3 lots')].sort()).toEqual(['2026', '3']);
  });

  it('ignores leading zeros in dates', () => {
    expect(extractNumbers('05.03.2026')).toEqual(extractNumbers('5/3/2026'));
  });
});

describe('checkNumbers', () => {
  it('passes when every source number appears in the translation', () => {
    const result = checkNumbers(
      'Frist 31.12.2026, Wert 250.000 EUR',
      'Deadline 31/12/2026, value 250,000 EUR',
    );
    expect(result).toEqual({ ok: true, missing: [] });
  });

  it('catches a changed number', () => {
    const result = checkNumbers('Wert 250.000 EUR', 'Value 25,000 EUR');
    expect(result.ok).toBe(false);
    expect(result.missing).toEqual(['250000']);
  });

  it('allows extra numbers in the translation', () => {
    expect(checkNumbers('Los 1', 'Lot 1 (one)').ok).toBe(true);
  });
});
