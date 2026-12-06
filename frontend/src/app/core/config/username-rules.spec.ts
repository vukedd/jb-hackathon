import { usernameKey } from './username-rules';

describe('usernameKey (same cases as backend TestUsernameKey)', () => {
  it.each([
    ['Andrija 1', 'andrija1'],
    ['ANDRIJA-1', 'andrija1'],
    ['andrija_1', 'andrija1'],
    ['José', 'jose'],
    ['Đorđe', 'đorđe'],
    ['Марко', 'марко'],
    ['Петар', 'петар'],
    ['  ana  dev ', 'anadev'],
  ])('%s → %s', (input, want) => {
    expect(usernameKey(input)).toBe(want);
  });
});
