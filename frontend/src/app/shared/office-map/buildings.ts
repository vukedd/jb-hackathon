/**
 * Pixel-art sprites of the JetBrains office buildings, drawn on the trip map above each office.
 *
 * Each sprite is a grid of characters; every character is one "pixel" whose colour comes from
 * PIXEL_CLASSES (styled in office-map.css). `.` is transparent. `W` are windows: they light up
 * when Kodee reaches the office. Edit a building by editing its rows (all rows must be equally long).
 *
 * `source` says how close a sprite is to the real building, so we know which ones still need work:
 * - 'photo': drawn from an exterior photo
 * - 'description': drawn from a written description (materials, floors)
 * - 'approximate': no photo or description found yet; a plausible office building for the city
 */
export interface BuildingSprite {
  /** Building name and address, shown in the tooltip. */
  readonly name: string;
  readonly source: 'photo' | 'description' | 'approximate';
  readonly rows: readonly string[];
}

/** Pixel character → CSS class (office-map.css). */
export const PIXEL_CLASSES: Readonly<Record<string, string>> = {
  K: 'px-outline',
  W: 'px-window',
  w: 'px-white',
  c: 'px-cream',
  s: 'px-granite',
  S: 'px-granite-dark',
  p: 'px-stone',
  m: 'px-myo-green',
  a: 'px-arcade',
  d: 'px-frame',
  G: 'px-glass-green',
  g: 'px-glass-arch',
  b: 'px-glass-blue',
  B: 'px-glass-dark',
  r: 'px-brick',
  R: 'px-brick-dark',
  o: 'px-tuff',
  O: 'px-tuff-dark',
  t: 'px-tree',
  T: 'px-tree-dark',
  n: 'px-trunk',
  y: 'px-clock',
};

export const BUILDINGS: Readonly<Record<string, BuildingSprite>> = {
  belgrade: {
    name: 'Belgrade Office Park, Đorđa Stanojevića 12',
    source: 'photo',
    rows: [
      'KKKKKKKKKKKKKK',
      'KGGGGGGGGGGGGK',
      'KGWWGWWGWWGWWK',
      'KGGGGGGGGGGGGK',
      'KGWWGWWGWWGWWK',
      'KGGGGGGGGGGGGK',
      'KGWWGWWGWWGWWK',
      'KGGGGGGGGGGGGK',
      'KGWWGWWGWWGWWK',
      'KGGGGGGGGGGGGK',
      'KGWWGWWGWWGWWK',
      'KGGGGGGGGGGGGK',
      'KwwwwwwwwwwwGK',
      'KKKKKKKKKKKKKK',
    ],
  },
  munich: {
    name: 'MY.O, Christoph-Rapparini-Bogen 23',
    source: 'photo',
    rows: [
      'KKKKKKKKKKKKKKK',
      'KmmmmmmmmmmmmmK',
      'KmmWmmmWmmmWmmK',
      'KmWWWmWWWmWWWmK',
      'KmWWWmWWWmWWWmK',
      'KmmmmmmmmmmmmmK',
      'KmWmWmWmWmWmWmK',
      'KmmmmmmmmmmmmmK',
      'KmWmWmWmWmWmWmK',
      'KmmmmmmmmmmmmmK',
      'KmWmWmWmWmWmWmK',
      'KmmmmmmmmmmmmmK',
      'KmWmWmWmWmWmWmK',
      'KmmmmmmmmmmmmmK',
      'KmmammmammmammK',
      'KmaaamaaamaaamK',
      'KmaaamaaamaaamK',
      'KKKKKKKKKKKKKKK',
    ],
  },
  prague: {
    name: 'Kavčí Hory Office Park, Na Hřebenech II 1718/8',
    source: 'photo',
    rows: [
      'KKKKKKKK........',
      'KwwwwwwK........',
      'KWWWWWWK........',
      'KwwwwwwK........',
      'KWWWWWWKKKKKKKKK',
      'KwwwwwwKwwwwwwwK',
      'KWWWWWWKWWWWWWWK',
      'KwwwwwwKwwwwwwwK',
      'KWWWWWWKWWWWWWWK',
      'KwwwwwwKwwwwwwwK',
      'KWWWWWWKWWWWWWWK',
      'KwwwwwwKwwwwwwwK',
      'KwwbbwwKwwwwwwwK',
      'KKKKKKKKKKKKKKKK',
    ],
  },
  berlin: {
    name: 'Cuvry Campus, Cuvrystraße 53, Haus F',
    source: 'photo',
    rows: [
      '......KKKK....',
      '.....KrrrrK...',
      'KKKKKKrrrrK...',
      'KrrrrrWWrrrK..',
      'KrrrrrWWrrrK..',
      'KrrrrrrrrrrrK.',
      'KrrrrrWWrrrKKK',
      'KrrrrrWWrrrKrr',
      'KrrrrrrrrrKrrK',
      'KrrrrrWWrrrKrr',
      'KrrrrrWWrrrKrr',
      'KrrrrrrrrrKrrK',
      'KrrrrrWWrrrKrr',
      'KKKKKKKKKKKKKK',
    ],
  },
  warsaw: {
    name: 'Hala Koszyki, Koszykowa 61',
    source: 'photo',
    rows: [
      '........KKKKKKKK',
      '........KwWwWwWK',
      '........KwwwwwwK',
      'KKK...KKKwWwWwWK',
      'KcK...KcKwwwwwwK',
      'KcKKKKKcKwWwWwWK',
      'KcccKcccKwwwwwwK',
      'KccKgKccKwWwWwWK',
      'KcKgggKcKwwwwwwK',
      'KcKgggKcKwWwWwWK',
      'KcKgggKcKwwwwwwK',
      'KccKWKccKwWwWwWK',
      'KccKWKccKwwwwwwK',
      'KKKKKKKKKKKKKKKK',
    ],
  },
  amsterdam: {
    name: 'Terrace Tower, Gelrestraat 16 (HQ)',
    source: 'photo',
    rows: [
      '........KKKKKKKK',
      '........KGWGGWGK',
      '......T.KddddddK',
      '......t.KGGWGGWK',
      '......KKKddddddK',
      '......KGWGGWGGWK',
      '....T.KddddddddK',
      '....t.KGGWGGWGGK',
      '....KKKddddddddK',
      '....KGWGGWGGWGGK',
      '..T.KddddddddddK',
      '..t.KGGWGGWGGWGK',
      '..KKKddddddddddK',
      '..KGWGGWGGWGGWGK',
      '..KddddddddddddK',
      '..KGGWGGWGGWGGWK',
      '..KddddddddddddK',
      'KKKKKKKKKKKKKKKK',
    ],
  },
  london: {
    name: '1 Mark Square, Shoreditch',
    source: 'description',
    rows: [
      'KKKKKKKKKKKKKK',
      'KbbbbbbbbbbbbK',
      'KKKKKKKKKKKKKK',
      'KrWWrWWrWWrWWK',
      'KrWWrWWrWWrWWK',
      'KrrrrrrrrrrrrK',
      'KrWWrWWrWWrWWK',
      'KrWWrWWrWWrWWK',
      'KrrrrrrrrrrrrK',
      'KrWWrWWrWWrWWK',
      'KrWWrWWrWWrWWK',
      'KrrrrrrrrrrrrK',
      'KrrrrrWWrrrrrK',
      'KKKKKKKKKKKKKK',
    ],
  },
  madrid: {
    name: 'Paseo de la Castellana 43',
    source: 'description',
    rows: [
      'KKKKKKKKKKKK',
      'KsWsWsWsWsWK',
      'KssssssssssK',
      'KsWsWsWsWsWK',
      'KssssssssssK',
      'KsWsWsWsWsWK',
      'KssssssssssK',
      'KsWsWsWsWsWK',
      'KssssssssssK',
      'KsWsWsWsWsWK',
      'KssssssssssK',
      'KsWsWsWsWsWK',
      'KssssssssssK',
      'KSSSSSSSSSSK',
      'KbbbbWWbbbbK',
      'KKKKKKKKKKKK',
    ],
  },
  paphos: {
    name: '24 Nicodemou Mylona Street',
    source: 'approximate',
    rows: [
      '.ttt............',
      'tt.tt.KKKKKKKKKK',
      '..n...KwWwWwWwWK',
      '..n...KwwwwwwwwK',
      '..n...KwWwWwWwWK',
      '..n...KwwwwwwwwK',
      '..n...KwWwWwWwWK',
      '..n...KwwwbbwwwK',
      'KKKKKKKKKKKKKKKK',
    ],
  },
  limassol: {
    name: 'Avenue 15, Makariou III 181',
    source: 'photo',
    rows: [
      'KKKKKKKKKKKK',
      'KbbbbbbbbbbK',
      'KWSbWSbWSbWK',
      'KWWWWWWWWWWK',
      'KWSbWSbWSbWK',
      'KWWWWWWWWWWK',
      'KWSbWSbWSbWK',
      'KWWWWWWWWWWK',
      'KWSbWSbWSbWK',
      'KWWWWWWWWWWK',
      'KWSbWSbWSbWK',
      'KWWWWWWWWWWK',
      'KWSbWSbWSbWK',
      'KbbbbbbbbbWK',
      'KbbbbbbbbbWK',
      'KKKKKKKKKKKK',
    ],
  },
  yerevan: {
    name: 'Grigor Lusavorich Street 9',
    source: 'approximate',
    rows: [
      'KKKKKKKKKKKKKK',
      'KOOOOOOOOOOOOK',
      'KoWWooWWooWWoK',
      'KoWWooWWooWWoK',
      'KooooooooooooK',
      'KoWWooWWooWWoK',
      'KoWWooWWooWWoK',
      'KooooooooooooK',
      'KoWWooWWooWWoK',
      'KoWWooWWooWWoK',
      'KooooooooooooK',
      'KKKKKKKKKKKKKK',
    ],
  },
  shanghai: {
    name: 'Agile International Plaza, 525 Xizang Zhong Road',
    source: 'photo',
    rows: [
      '....KK....',
      '....KK....',
      '...KKKK...',
      '..KBBBBK..',
      '..KbWbWK..',
      '.KKKKKKKK.',
      '.KbWbWbWK.',
      '.KBBBBBBK.',
      '.KbWbWbWK.',
      '.KBBBBBBK.',
      '.KbWbWbWK.',
      '.KBBBBBBK.',
      '.KbWbWbWK.',
      '.KBBBBBBK.',
      '.KbWbWbWK.',
      '.KBBBBBBK.',
      '.KbWbWbWK.',
      '.KBBBBBBK.',
      '.KbWbWbWK.',
      '.KBBBBBBK.',
      '.KbbWWbbK.',
      'KKKKKKKKKK',
    ],
  },
  fostercity: {
    name: 'Parkside Towers, 989 East Hillsdale Blvd',
    source: 'photo',
    rows: [
      '...KKKKKKKKKK.....',
      '..KBBBBBBBBpK.....',
      '.KppppppppppK.....',
      '.KBBBBBBBBBpK.....',
      '.KpWpWpWpWpWKKKKK.',
      '.KppppppppppKpppK.',
      '.KpWpWpWpWpWKWpWK.',
      '.KppppppppppKpppK.',
      '.KpWpWpWpWpWKWpWK.',
      '.KppppppppppKpppK.',
      'KKBBBBBBBBBBBBBBK.',
      'KpppppSSpppppppppK',
      'KpppppSSpppppppppK',
      'KKKKKKKKKKKKKKKKKK',
    ],
  },
  marlton: {
    name: '10 Lake Center Drive',
    source: 'photo',
    rows: [
      '..KKKKKKKKKKKK..',
      '..KbbWbbWbbWbK..',
      '..KccccccccccK..',
      '..KbbWbbWbbWbK..',
      '..KccccccccccK..',
      '.tKbbWbbWbbWbK..',
      'ttKccccccccccK..',
      '.nKccccWWccccK..',
      'KKKKKKKKKKKKKKKK',
    ],
  },
  boston: {
    name: 'Waltham Watch Factory, 221 Crescent Street, Waltham',
    source: 'description',
    rows: [
      '.......KK.......',
      '......KRRK......',
      '......KRRK......',
      '.....KKKKKK.....',
      '.....KryyrK.....',
      '.....KryyrK.....',
      '.....KrrrrK.....',
      'KKKKKKrWWrKKKKKK',
      'KrrrrrrrrrrrrrrK',
      'KrWWrWWrrWWrWWrK',
      'KrWWrWWrrWWrWWrK',
      'KrrrrrrrrrrrrrrK',
      'KrWWrWWrrWWrWWrK',
      'KrWWrWWrrWWrWWrK',
      'KrrrrrrWWrrrrrrK',
      'KKKKKKKKKKKKKKKK',
    ],
  },
};

export interface SpriteLayer {
  readonly cls: string;
  /** SVG path in pixel units: one rectangle per horizontal run of the same colour. */
  readonly d: string;
}

export interface Sprite {
  readonly name: string;
  readonly source: BuildingSprite['source'];
  /** Size in pixels. */
  readonly w: number;
  readonly h: number;
  readonly layers: readonly SpriteLayer[];
}

/** Turns a sprite's rows into one SVG path per colour (few DOM nodes, crisp pixels). */
export function toSprite(b: BuildingSprite): Sprite {
  const paths = new Map<string, string>();
  b.rows.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      const ch = row[x];
      let end = x + 1;
      while (end < row.length && row[end] === ch) end++;
      if (ch !== '.') {
        const cls = PIXEL_CLASSES[ch];
        paths.set(cls, (paths.get(cls) ?? '') + `M${x} ${y}h${end - x}v1h${x - end}z`);
      }
      x = end;
    }
  });
  return {
    name: b.name,
    source: b.source,
    w: b.rows[0].length,
    h: b.rows.length,
    layers: [...paths].map(([cls, d]) => ({ cls, d })),
  };
}

export const SPRITES: Readonly<Record<string, Sprite>> = Object.fromEntries(
  Object.entries(BUILDINGS).map(([key, b]) => [key, toSprite(b)]),
);
