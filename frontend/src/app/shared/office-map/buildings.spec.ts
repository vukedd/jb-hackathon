import { OFFICES } from '../../game/journey/offices';
import { BUILDINGS, PIXEL_CLASSES, SPRITES, toSprite } from './buildings';

describe('office building sprites', () => {
  it('every office on the route has a building', () => {
    for (const o of OFFICES) expect(BUILDINGS[o.key], o.key).toBeDefined();
  });

  for (const [key, b] of Object.entries(BUILDINGS)) {
    it(`${key}: rows are equally long and use known pixel colours`, () => {
      const width = b.rows[0].length;
      b.rows.forEach((row, i) => {
        expect(row.length, `${key} row ${i}`).toBe(width);
        for (const ch of row) {
          if (ch !== '.') expect(PIXEL_CLASSES[ch], `${key} row ${i}: unknown pixel "${ch}"`).toBeDefined();
        }
      });
    });
  }

  it('merges horizontal runs of one colour into a single rectangle', () => {
    const s = toSprite({ name: 'x', source: 'approximate', rows: ['KKW.', '.WWK'] });
    expect(s.w).toBe(4);
    expect(s.h).toBe(2);
    expect(s.layers.find((l) => l.cls === 'px-outline')?.d).toBe('M0 0h2v1h-2zM3 1h1v1h-1z');
    expect(s.layers.find((l) => l.cls === 'px-window')?.d).toBe('M2 0h1v1h-1zM1 1h2v1h-2z');
    expect(Object.keys(SPRITES).length).toBe(Object.keys(BUILDINGS).length);
  });
});
