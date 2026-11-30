import { describe, expect, it } from 'vitest';
import { classifySessionResponse } from './session-status';

const user = {
  id: 'u1',
  email: 'a@b.co',
  name: 'Ana',
  emailVerified: true,
  twoFactorEnabled: false,
  isPlatformAdmin: false,
};

describe('classifySessionResponse', () => {
  it('returns the user for a successful response', () => {
    expect(classifySessionResponse(200, { user })).toEqual({ status: 'ok', user });
  });

  it('maps a 401 to unauthenticated', () => {
    expect(classifySessionResponse(401, { error: { code: 'UNAUTHENTICATED' } })).toEqual({
      status: 'unauthenticated',
    });
  });

  it('maps verification and two factor errors', () => {
    expect(classifySessionResponse(403, { error: { code: 'EMAIL_NOT_VERIFIED' } })).toEqual({
      status: 'unverified',
    });
    expect(classifySessionResponse(403, { error: { code: 'TWO_FACTOR_REQUIRED' } })).toEqual({
      status: 'two-factor-required',
    });
  });

  it('maps any other 403 to forbidden', () => {
    expect(classifySessionResponse(403, { error: { code: 'FORBIDDEN' } })).toEqual({
      status: 'forbidden',
    });
  });

  it('treats malformed bodies and server errors as errors, not as signed out', () => {
    expect(classifySessionResponse(200, {})).toEqual({ status: 'error' });
    expect(classifySessionResponse(500, null)).toEqual({ status: 'error' });
    expect(classifySessionResponse(502, 'bad gateway')).toEqual({ status: 'error' });
  });
});
