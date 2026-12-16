import { LoginRateLimiter } from './login-rate-limiter.js';

describe('LoginRateLimiter', () => {
  it('bloquea tras 5 fallos y libera pasados 15 minutos', () => {
    const l = new LoginRateLimiter();
    const t0 = 1_000_000;
    for (let i = 0; i < 5; i++) {
      l.assertAllowed('1.1.1.1', t0);
      l.registerFailure('1.1.1.1', t0);
    }
    expect(() => l.assertAllowed('1.1.1.1', t0 + 1000)).toThrow(
      /Demasiados intentos/,
    );
    expect(() => l.assertAllowed('2.2.2.2', t0 + 1000)).not.toThrow();
    expect(() =>
      l.assertAllowed('1.1.1.1', t0 + 15 * 60_000 + 1),
    ).not.toThrow();
  });
  it('un login correcto reinicia el contador de esa IP', () => {
    const l = new LoginRateLimiter();
    for (let i = 0; i < 4; i++) l.registerFailure('1.1.1.1');
    l.registerSuccess('1.1.1.1');
    for (let i = 0; i < 4; i++) l.registerFailure('1.1.1.1');
    expect(() => l.assertAllowed('1.1.1.1')).not.toThrow();
  });
});
