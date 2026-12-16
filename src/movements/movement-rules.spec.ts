import { shapeError } from './movement-rules.js';

describe('shapeError', () => {
  it('acepta las formas válidas', () => {
    expect(shapeError({ type: 'INCOME', toFundId: 'a' })).toBeNull();
    expect(
      shapeError({ type: 'EXPENSE', fromFundId: 'a', categoryId: 'c' }),
    ).toBeNull();
    expect(
      shapeError({ type: 'TRANSFER', fromFundId: 'a', toFundId: 'b' }),
    ).toBeNull();
    expect(shapeError({ type: 'LOAN_PAYMENT', fromFundId: 'a' })).toBeNull();
    expect(
      shapeError({ type: 'ADJUSTMENT', toFundId: 'a', note: 'corrección' }),
    ).toBeNull();
  });
  it('rechaza lo incorrecto', () => {
    expect(shapeError({ type: 'EXPENSE', fromFundId: 'a' })).toMatch(
      /categoría/,
    );
    expect(
      shapeError({ type: 'TRANSFER', fromFundId: 'a', toFundId: 'a' }),
    ).toMatch(/distintos/);
    expect(
      shapeError({ type: 'INCOME', fromFundId: 'a', toFundId: 'b' }),
    ).not.toBeNull();
    expect(shapeError({ type: 'ADJUSTMENT', toFundId: 'a' })).toMatch(/nota/);
    expect(
      shapeError({
        type: 'TRANSFER',
        fromFundId: 'a',
        toFundId: 'b',
        categoryId: 'c',
      }),
    ).toMatch(/categoría/);
  });
});
