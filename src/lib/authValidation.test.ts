import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  getPasswordStrength,
  getUserInitial,
  normalizeEmail,
  validateConfirmPassword,
  validateEmail,
  validateName,
  validatePassword,
} from './authValidation.ts';

describe('authValidation', () => {
  it('validates names for presence and max length', () => {
    assert.ok(validateName('') !== null);
    assert.ok(validateName('   ') !== null);
    assert.ok(validateName('a'.repeat(61)) !== null);
    assert.equal(validateName('Ama Mensah'), null);
  });

  it('validates and normalizes emails', () => {
    assert.ok(validateEmail('') !== null);
    assert.ok(validateEmail('not-an-email') !== null);
    assert.ok(validateEmail('ama@domain') !== null);
    assert.equal(validateEmail('  Ama@Example.COM '), null);
    assert.equal(normalizeEmail('  Ama@Example.COM '), 'ama@example.com');
  });

  it('validates password length and confirmation match', () => {
    assert.ok(validatePassword('') !== null);
    assert.ok(validatePassword('short7!') !== null);
    assert.equal(validatePassword('valid123'), null);

    assert.ok(validateConfirmPassword('valid123', '') !== null);
    assert.ok(validateConfirmPassword('valid123', 'different') !== null);
    assert.equal(validateConfirmPassword('valid123', 'valid123'), null);
  });

  it('scores password strength progressively', () => {
    assert.equal(getPasswordStrength('').level, 'empty');
    assert.equal(getPasswordStrength('abc').level, 'weak');
    assert.equal(getPasswordStrength('aaaaaaaa').level, 'weak');
    assert.equal(getPasswordStrength('budget26').level, 'fair');
    assert.equal(getPasswordStrength('Budget2026').level, 'good');
    assert.equal(getPasswordStrength('Budget!2026Safe').level, 'strong');
  });

  it('derives a single uppercase user initial from name or email', () => {
    assert.equal(getUserInitial('ama mensah', 'kofi@example.com'), 'A');
    assert.equal(getUserInitial('  ', 'kofi@example.com'), 'K');
    assert.equal(getUserInitial(null, null), 'S');
  });
});
