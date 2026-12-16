import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  formatMinorMoney,
  fromMinor,
  minorToKeypadString,
  multiplyMinor,
  parseKeypadToMinor,
  splitMinorMoney,
  toMinor,
} from './money.ts';

describe('money helpers', () => {
  it('converts major amounts to integer minor units accurately', () => {
    assert.equal(toMinor(0), 0);
    assert.equal(toMinor(-0), 0);
    assert.equal(toMinor(12.34), 1234);
    assert.equal(toMinor(19.99), 1999);
    assert.equal(toMinor(0.1 + 0.2), 30);
    assert.equal(toMinor(1.005), 101);
    assert.equal(toMinor(-45.67), -4567);
  });

  it('converts integer minor units back to major amounts', () => {
    assert.equal(fromMinor(0), 0);
    assert.equal(fromMinor(1234), 12.34);
    assert.equal(fromMinor(5), 0.05);
    assert.equal(fromMinor(-4567), -45.67);
  });

  it('throws on invalid inputs', () => {
    assert.throws(() => toMinor(Number.NaN), RangeError);
    assert.throws(() => toMinor(Number.POSITIVE_INFINITY), RangeError);
    assert.throws(() => fromMinor(12.5), RangeError);
    assert.throws(() => fromMinor(Number.NaN), RangeError);
  });

  it('formats integer minor units with thousands separators and exact decimals', () => {
    assert.equal(formatMinorMoney(123456), 'GHC 1,234.56');
    assert.equal(formatMinorMoney(-450000), '-GHC 4,500.00');
    assert.equal(formatMinorMoney(0, '$'), '$0.00');
    assert.equal(formatMinorMoney(5, '$'), '$0.05');
    assert.equal(formatMinorMoney(123456, '$'), '$1,234.56');
    assert.equal(formatMinorMoney(-450000, '$'), '-$4,500.00');
    const parts = splitMinorMoney(450050, '$');
    assert.deepEqual(parts, {
      sign: '',
      currency: '$',
      whole: '4,500',
      decimals: '.50',
      formatted: '$4,500.50',
    });
  });

  it('parses keypad strings to minor units and back without float drift', () => {
    assert.equal(parseKeypadToMinor(''), 0);
    assert.equal(parseKeypadToMinor('.'), 0);
    assert.equal(parseKeypadToMinor('4500'), 450000);
    assert.equal(parseKeypadToMinor('19.99'), 1999);
    assert.equal(parseKeypadToMinor('12.3'), 1230);
    assert.equal(parseKeypadToMinor('.5'), 50);
    assert.equal(parseKeypadToMinor('12.'), 1200);

    assert.equal(minorToKeypadString(0), '');
    assert.equal(minorToKeypadString(450000), '4500');
    assert.equal(minorToKeypadString(18550), '185.5');
    assert.equal(minorToKeypadString(18505), '185.05');
    assert.equal(multiplyMinor(9275, 2), 18550);
  });
});
