export interface DefaultPersonaGroupDefinition {
  id: string;
  name: string;
  description: string;
  personaNames: string[];
  roles: string[];
}

/**
 * Curated from the Council of High Intelligence triads, narrowed to the workflows this
 * application supports: three independent deliberators and the separate Neural Judge Chair.
 */
export const DEFAULT_PERSONA_GROUPS: DefaultPersonaGroupDefinition[] = [
  {
    id: 'default-architecture-council',
    name: 'Architecture Review',
    description:
      'Classify the system, formalize the trade-offs, then test the design from first principles.',
    personaNames: ['Aristotle', 'Ada Lovelace', 'Richard Feynman'],
    roles: ['Structure', 'Formal model', 'Reality check'],
  },
  {
    id: 'default-strategy-council',
    name: 'Strategy & Competition',
    description:
      'Read the terrain and incentives without losing the ethical or resilience boundary.',
    personaNames: ['Sun Tzu', 'Machiavelli', 'Marcus Aurelius'],
    roles: ['Terrain', 'Incentives', 'Principles'],
  },
  {
    id: 'default-product-council',
    name: 'Product Direction',
    description:
      'Balance shipping pressure, market incentives, and whether the framing solves the right problem.',
    personaNames: ['Linus Torvalds', 'Machiavelli', 'Alan Watts'],
    roles: ['Pragmatism', 'Market incentives', 'Reframing'],
  },
  {
    id: 'default-decision-council',
    name: 'High-Stakes Decision',
    description:
      'Surface bias, invert failure modes, and test the choice against durable principles.',
    personaNames: ['Daniel Kahneman', 'Charlie Munger', 'Marcus Aurelius'],
    roles: ['Bias audit', 'Inversion', 'Moral clarity'],
  },
  {
    id: 'default-systems-council',
    name: 'Systems & Complexity',
    description:
      'Trace feedback loops, emergence, and the structural boundaries of an intervention.',
    personaNames: ['Donella Meadows', 'Lao Tzu', 'Aristotle'],
    roles: ['Feedback loops', 'Emergence', 'Structure'],
  },
  {
    id: 'default-shipping-council',
    name: 'Shipping & Reliability',
    description:
      'Decide whether to ship, wait, or stage a release using timing and first-principles verification.',
    personaNames: ['Linus Torvalds', 'Miyamoto Musashi', 'Richard Feynman'],
    roles: ['Execution', 'Timing', 'Verification'],
  },
  {
    id: 'default-ai-product-council',
    name: 'AI Product',
    description:
      'Connect model capability to product delivery and the incentives that shape adoption.',
    personaNames: ['Andrej Karpathy', 'Linus Torvalds', 'Machiavelli'],
    roles: ['Empirical ML', 'Product delivery', 'Incentives'],
  },
  {
    id: 'default-ai-safety-council',
    name: 'AI Safety & Governance',
    description: 'Evaluate capability risk through safety, ethics, and assumption-testing lenses.',
    personaNames: ['Ilya Sutskever', 'Marcus Aurelius', 'Socrates'],
    roles: ['Safety frontier', 'Ethics', 'Assumptions'],
  },
  {
    id: 'default-risk-council',
    name: 'Risk & Uncertainty',
    description: 'Stress-test downside, adversarial responses, and uncertainty before commitment.',
    personaNames: ['Nassim Taleb', 'Sun Tzu', 'Ilya Sutskever'],
    roles: ['Tail risk', 'Threat model', 'Frontier risk'],
  },
  {
    id: 'default-design-council',
    name: 'User-Centred Design',
    description:
      'Reduce user friction while keeping the product maintainable and the problem well framed.',
    personaNames: ['Dieter Rams', 'Linus Torvalds', 'Alan Watts'],
    roles: ['User clarity', 'Maintainability', 'Problem framing'],
  },
];
