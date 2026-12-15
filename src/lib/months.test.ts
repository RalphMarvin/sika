import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  currentMonthKey,
  formatMonthLabel,
  formatMonthName,
  isItemActiveInMonth,
  isValidMonthKey,
  nextMonthKey,
  previousMonthKey,
  shiftMonthKey,
} from './months.ts';

describe('month helpers', () => {
  it('validates YYYY-MM month keys', () => {
    assert.equal(isValidMonthKey('2026-01'), true);
    assert.equal(isValidMonthKey('2026-12'), true);
    assert.equal(isValidMonthKey('2026-00'), false);
    assert.equal(isValidMonthKey('2026-13'), false);
    assert.equal(isValidMonthKey('2026-1'), false);
    assert.equal(isValidMonthKey('26-12'), false);
    assert.equal(isValidMonthKey('2026-12-01'), false);
  });

  it('shifts month keys across year boundaries', () => {
    assert.equal(previousMonthKey('2026-01'), '2025-12');
    assert.equal(previousMonthKey('2026-12'), '2026-11');
    assert.equal(shiftMonthKey('2026-12', 1), '2027-01');
  });

  it('evaluates isItemActiveInMonth for ongoing and bounded items', () => {
    const ongoing = { startMonth: '2026-11', endMonth: null };
    assert.equal(isItemActiveInMonth(ongoing, '2026-10'), false);
    assert.equal(isItemActiveInMonth(ongoing, '2026-11'), true);
    assert.equal(isItemActiveInMonth(ongoing, '2027-06'), true);

    const bounded = { startMonth: '2026-10', endMonth: '2026-12' };
    assert.equal(isItemActiveInMonth(bounded, '2026-09'), false);
    assert.equal(isItemActiveInMonth(bounded, '2026-10'), true);
    assert.equal(isItemActiveInMonth(bounded, '2026-11'), true);
    assert.equal(isItemActiveInMonth(bounded, '2026-12'), true);
    assert.equal(isItemActiveInMonth(bounded, '2027-01'), false);

    const singleMonth = { startMonth: '2026-12', endMonth: '2026-12' };
    assert.equal(isItemActiveInMonth(singleMonth, '2026-11'), false);
    assert.equal(isItemActiveInMonth(singleMonth, '2026-12'), true);
    assert.equal(isItemActiveInMonth(singleMonth, '2027-01'), false);
  });

  it('returns false for malformed month keys', () => {
    assert.equal(
      isItemActiveInMonth({ startMonth: '2026-11', endMonth: null }, '2026-13'),
      false,
    );
    assert.equal(
      isItemActiveInMonth({ startMonth: 'invalid', endMonth: null }, '2026-11'),
      false,
    );
  });

  it('derives currentMonthKey and formats labels', () => {
    assert.equal(currentMonthKey(new Date(2026, 0, 15)), '2026-01');
    assert.equal(currentMonthKey(new Date(2026, 11, 5)), '2026-12');
    assert.equal(nextMonthKey('2026-12'), '2027-01');
    assert.equal(formatMonthLabel('2026-12'), 'December 2026');
    assert.equal(formatMonthName('2026-02'), 'February');
  });
});
