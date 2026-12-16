import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { CURRENCY_SYMBOL } from '../config.ts';
import { buildMonthResultNotificationCopy } from './notificationCopy.ts';

describe('buildMonthResultNotificationCopy', () => {
  it('builds congratulatory copy for within-budget months with money to spare', () => {
    const copy = buildMonthResultNotificationCopy('2026-03', {
      status: 'within',
      budget: 250_000,
      used: 195_050,
      difference: 54_950,
    });

    assert.ok(copy);
    assert.equal(copy.title, 'You stayed within budget! 🎉');
    assert.ok(copy.body.includes(`${CURRENCY_SYMBOL}1,950.50`));
    assert.ok(copy.body.includes(`${CURRENCY_SYMBOL}2,500.00`));
    assert.ok(copy.body.includes(`${CURRENCY_SYMBOL}549.50 to spare`));
    assert.ok(copy.body.includes('March'));
    assert.ok(copy.body.includes('April'));
  });

  it('builds congratulatory on-target copy when spending equals budget exactly', () => {
    const copy = buildMonthResultNotificationCopy('2026-12', {
      status: 'within',
      budget: 100_000,
      used: 100_000,
      difference: 0,
    });

    assert.ok(copy);
    assert.equal(copy.title, 'You stayed within budget! 🎉');
    assert.ok(copy.body.includes('right on target'));
    assert.ok(copy.body.includes('December'));
    assert.ok(copy.body.includes('January'));
  });

  it('builds warm, encouraging copy for exceeded-budget months', () => {
    const copy = buildMonthResultNotificationCopy('2026-04', {
      status: 'exceeded',
      budget: 100_000,
      used: 112_500,
      difference: 12_500,
    });

    assert.ok(copy);
    assert.equal(copy.title, 'Over budget this time');
    assert.ok(copy.body.includes(`${CURRENCY_SYMBOL}1,125.00`));
    assert.ok(copy.body.includes(`${CURRENCY_SYMBOL}1,000.00`));
    assert.ok(copy.body.includes(`${CURRENCY_SYMBOL}125.00 over`));
    assert.ok(copy.body.includes('April'));
    assert.ok(copy.body.includes('May'));
    assert.ok(copy.body.includes("You've got this."));
  });

  it('returns null for skipped months', () => {
    const copy = buildMonthResultNotificationCopy('2026-04', {
      status: 'skipped',
      budget: 0,
      used: 0,
      difference: 0,
    });
    assert.equal(copy, null);
  });
});
