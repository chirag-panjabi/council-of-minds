import { describe, expect, it } from 'vitest';
import personas from '@/lib/db/fixtures/generated-personas.json';

describe('official persona prompt baseline', () => {
  it('gives every generated official persona the runtime contract', () => {
    expect(personas).toHaveLength(20);
    for (const persona of personas) {
      expect(persona.instructions).toContain('## Application Runtime Contract');
      expect(persona.instructions).toContain('### Guided Deliberation');
      expect(persona.instructions).toContain('### Open Forum and Direct Conversations');
    }
  });

  it('makes the Guided phase protocol override legacy persona formatting', () => {
    const ada = personas.find((persona) => persona.name === 'Ada Lovelace');
    const judge = personas.find((persona) => persona.name === 'Neural Judge');

    expect(ada?.instructions).toContain('the phase prompt is authoritative');
    expect(ada?.instructions).toContain('Do not use legacy generic Council headings');
    expect(judge?.instructions).toContain(
      'Only the independent Chair may issue the structured verdict',
    );
  });
});
