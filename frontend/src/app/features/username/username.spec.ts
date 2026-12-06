import { suggestAnother } from './username';

describe('suggestAnother', () => {
  it.each([
    ['andrija1', 'andrija2'],
    ['ana', 'ana2'],
    ['kodee9', 'kodee10'],
    ['abcdefghijklmno9', 'abcdefghijklmno2'], // 16 = USERNAME_MAX: no room for "10"
  ])('%s → %s', (name, want) => {
    expect(suggestAnother(name)).toBe(want);
  });
});
