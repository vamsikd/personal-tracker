import { formatPaise, rupeesToPaise } from '../currency';

describe('formatPaise', () => {
  it('formats zero and sub-rupee amounts', () => {
    expect(formatPaise(0)).toBe('₹0.00');
    expect(formatPaise(0, { compact: true })).toBe('₹0');
    expect(formatPaise(5)).toBe('₹0.05');
    expect(formatPaise(50, { compact: true })).toBe('₹0.50');
  });

  it('formats standard amounts with Indian digit grouping (en-IN)', () => {
    expect(formatPaise(99900)).toBe('₹999.00');
    expect(formatPaise(100000)).toBe('₹1,000.00');
    expect(formatPaise(12450000)).toBe('₹1,24,500.00');
    expect(formatPaise(12450000, { compact: true })).toBe('₹1,24,500');
    expect(formatPaise(12450075, { compact: true })).toBe('₹1,24,500.75');
    expect(formatPaise(1000000000)).toBe('₹1,00,00,000.00');
  });

  it('formats negative amounts cleanly', () => {
    expect(formatPaise(-125050)).toBe('-₹1,250.50');
    expect(formatPaise(-10000000, { compact: true })).toBe('-₹1,00,000');
  });

  it('supports whole-rupee rounding and spaced rupee symbol for consolidated totals', () => {
    expect(formatPaise(1245050, { round: true })).toBe('₹12,451');
    expect(formatPaise(1245049, { round: true, spaced: true })).toBe('₹\u00A012,450');
    expect(formatPaise(-9949, { round: true, spaced: true })).toBe('-₹\u00A099');
    expect(formatPaise(-20, { round: true })).toBe('₹0');
  });

  it('supports abbreviated Indian K / L / Cr formatting for compact summary tiles', () => {
    expect(formatPaise(85000, { abbreviate: true })).toBe('₹850');
    expect(formatPaise(185000, { abbreviate: true })).toBe('₹1.85K');
    expect(formatPaise(180000, { abbreviate: true })).toBe('₹1.8K');
    expect(formatPaise(4500000, { abbreviate: true })).toBe('₹45K');
    expect(formatPaise(12450000, { abbreviate: true })).toBe('₹1.25L');
    expect(formatPaise(1500000000, { abbreviate: true })).toBe('₹1.5Cr');
    expect(formatPaise(-185000, { abbreviate: true })).toBe('-₹1.85K');
  });

  it('rejects non-integer paise values', () => {
    expect(() => formatPaise(10.5)).toThrow(RangeError);
    expect(() => formatPaise(Number.NaN)).toThrow(RangeError);
  });
});

describe('rupeesToPaise', () => {
  it('converts rupee values to exact integer paise', () => {
    expect(rupeesToPaise(0)).toBe(0);
    expect(rupeesToPaise(19.99)).toBe(1999);
    expect(rupeesToPaise(124500.5)).toBe(12450050);
    expect(rupeesToPaise(-42.1)).toBe(-4210);
  });

  it('rejects non-finite values', () => {
    expect(() => rupeesToPaise(Number.NaN)).toThrow(RangeError);
    expect(() => rupeesToPaise(Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });
});
