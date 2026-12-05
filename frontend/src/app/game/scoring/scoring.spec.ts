import { careerLevelFor, metersFor, tierInfo } from './scoring';

describe('scoring (display only)', () => {
  it('maps tiers to meters from the tier table', () => {
    expect(metersFor('student')).toBe(100);
    expect(metersFor('jetbrillion')).toBe(1000);
    expect(metersFor(null)).toBe(0);
    expect(metersFor('staff', [{ key: 'staff', label: 'Staff', meters: 999 }])).toBe(999);
  });

  it('adds a badge, accent and description to each tier', () => {
    const t = tierInfo('medior');
    expect(t.label).toBe('Medior');
    expect(t.badge).toBe('L3');
    expect(t.description.length).toBeGreaterThan(0);
  });

  it('career level = highest tier reachable by answering all 6 questions at it', () => {
    expect(careerLevelFor(0).tier).toBe('student');
    expect(careerLevelFor(1199).tier).toBe('student');
    expect(careerLevelFor(1200).tier).toBe('intern');
    expect(careerLevelFor(3000).tier).toBe('medior');
    expect(careerLevelFor(5999).tier).toBe('staff');
    expect(careerLevelFor(6000).tier).toBe('jetbrillion');
  });
});
