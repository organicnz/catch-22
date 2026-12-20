import { describe, expect, it } from 'bun:test';
import { NZ_BANKS } from '@/components/checkout/NZBankSelector';

/**
 * Contract for the bank-transfer selector, moved here from a Playwright test
 * that could never run.
 *
 * `NZBankSelector` renders in the post-order success view ("here is our account
 * number"), and the e2e suite deliberately never places an order because that
 * writes real rows to the production `orders` table. The data this UI depends on
 * is static, so it is asserted directly — the same guarantee, without touching
 * live data.
 */
describe('NZ_BANKS', () => {
  it('offers ANZ first, with instant clearance', () => {
    const anz = NZ_BANKS[0];
    expect(anz.id).toBe('anz');
    expect(anz.speed).toBe('instant');
    expect(anz.speedText).toBe('Instant Clearance');
  });

  it('describes interbank transfers as 1–2 hour clearance', () => {
    const interbank = NZ_BANKS.filter((bank) => bank.id !== 'anz');
    expect(interbank.length).toBeGreaterThan(0);
    for (const bank of interbank) {
      expect(bank.speed).toBe('1-2h');
      expect(bank.speedText).toBe('1–2 Hours');
      expect(bank.notes).toMatch(/1–2 (business )?hours/);
    }
  });

  it('gives every named bank a portal URL and the catch-all none', () => {
    for (const bank of NZ_BANKS) {
      if (bank.id === 'other') {
        // Catch-all entry: no single bank to link to, so the UI ships no portal.
        expect(bank.portalUrl).toBe('');
      } else {
        expect(bank.portalUrl).toMatch(/^https:\/\//);
      }
      expect(bank.id).toMatch(/^[a-z0-9-]+$/);
      expect(bank.shortName.length).toBeGreaterThan(0);
      expect(bank.name.length).toBeGreaterThan(0);
    }
  });

  it('keeps ids unique so the selector cannot mis-key a bank', () => {
    const ids = NZ_BANKS.map((bank) => bank.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
