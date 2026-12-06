import { buildCsvDocument, buildJsonBackup, escapeCsvCell } from '../formatters';

describe('core export formatters', () => {
  it('escapes commas, quotes, and newlines in CSV cells', () => {
    expect(escapeCsvCell('BigBasket')).toBe('BigBasket');
    expect(escapeCsvCell('Milk, bread')).toBe('"Milk, bread"');
    expect(escapeCsvCell('He said "hi"')).toBe('"He said ""hi"""');
    expect(escapeCsvCell(null)).toBe('');
  });

  it('builds a valid CSV document and pretty JSON backup', () => {
    const csv = buildCsvDocument(
      ['Date', 'Merchant', 'Amount'],
      [
        ['2026-12-06', 'BigBasket', 1250],
        ['2026-12-05', 'Cafe, Indiranagar', 420.5],
      ],
    );
    expect(csv).toBe('Date,Merchant,Amount\n2026-12-06,BigBasket,1250\n2026-12-05,"Cafe, Indiranagar",420.5');

    const json = buildJsonBackup({ version: 1, count: 2 });
    expect(JSON.parse(json)).toEqual({ version: 1, count: 2 });
  });
});
