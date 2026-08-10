import { describe, expect, it } from 'vitest';
import { DEFAULT_PERSONA_GROUPS } from '@/lib/db/defaultGroups';
import personas from '@/lib/db/fixtures/generated-personas.json';

describe('default Council groups', () => {
  it('provides bounded, reference-derived triads for Guided Deliberation', () => {
    expect(DEFAULT_PERSONA_GROUPS).toHaveLength(10);
    expect(new Set(DEFAULT_PERSONA_GROUPS.map((group) => group.id)).size).toBe(
      DEFAULT_PERSONA_GROUPS.length,
    );

    for (const group of DEFAULT_PERSONA_GROUPS) {
      expect(group.personaNames).toHaveLength(3);
      expect(new Set(group.personaNames).size).toBe(3);
      expect(group.personaNames).not.toContain('Neural Judge');
      expect(group.roles).toHaveLength(3);
      expect(
        group.personaNames.every((name) => personas.some((persona) => persona.name === name)),
      ).toBe(true);
    }
  });

  it('includes practical panels for architecture, decisions, AI, risk, and design', () => {
    const names = DEFAULT_PERSONA_GROUPS.map((group) => group.name);
    expect(names).toEqual(
      expect.arrayContaining([
        'Architecture Review',
        'High-Stakes Decision',
        'AI Product',
        'Risk & Uncertainty',
        'User-Centred Design',
      ]),
    );
  });
});
