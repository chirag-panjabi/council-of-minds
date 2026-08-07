import { describe, expect, it } from 'vitest';
import type { CouncilRun, CouncilSeatSnapshot } from '@/types';
import {
  buildAnonymizedPhasePacket,
  buildCouncilCallPlan,
  parseStance,
  tallyStances,
} from '@/lib/council/protocol';
import { buildPhase2Prompt } from '@/lib/council/prompts';

const seats: CouncilSeatSnapshot[] = [
  {
    id: 'seat-a',
    kind: 'deliberator',
    personaId: 'a',
    personaName: 'Ada Lovelace',
    personaRole: 'Engineer',
    personaSystemPrompt: 'Use formal reasoning.',
    provider: 'mock',
    model: 'mock-dialectic',
    anonymizedLabel: 'Member A',
  },
  {
    id: 'seat-b',
    kind: 'deliberator',
    personaId: 'b',
    personaName: 'Grace Hopper',
    personaRole: 'Engineer',
    personaSystemPrompt: 'Use practical reasoning.',
    provider: 'mock',
    model: 'mock-dialectic',
    anonymizedLabel: 'Member B',
  },
];

function runFixture(): CouncilRun {
  return {
    id: 'run-1',
    chatId: 'chat-1',
    protocolVersion: 1,
    mode: 'guided_quick',
    status: 'running',
    phase: 'phase_2',
    decisionBrief: {
      question: 'Should we ship?',
      candidates: [
        { id: 'ship', label: 'Ship' },
        { id: 'wait', label: 'Wait' },
      ],
    },
    seats,
    chair: {
      ...seats[0],
      id: 'chair',
      kind: 'chair',
      personaId: 'judge',
      personaName: 'Neural Judge',
    },
    budget: { limit: 7, planned: 5, used: 2 },
    phaseRecords: [
      {
        id: 'r1a',
        phase: 'phase_1',
        seatId: 'seat-a',
        speakerPersonaId: 'a',
        status: 'completed',
        promptVersion: 1,
        systemPrompt: '',
        userPrompt: '',
        output: 'Ada Lovelace recommends ship.',
      },
      {
        id: 'r1b',
        phase: 'phase_1',
        seatId: 'seat-b',
        speakerPersonaId: 'b',
        status: 'completed',
        promptVersion: 1,
        systemPrompt: '',
        userPrompt: '',
        output: 'Grace Hopper recommends wait.',
      },
    ],
    createdAt: 1,
    updatedAt: 1,
  };
}

describe('Council protocol', () => {
  it('plans bounded protocol calls', () => {
    expect(buildCouncilCallPlan('guided_quick', 3)).toMatchObject({
      plannedCalls: 7,
      fitsHardLimit: true,
    });
    expect(buildCouncilCallPlan('guided_full', 4)).toMatchObject({
      plannedCalls: 13,
      fitsHardLimit: false,
    });
  });

  it('does not expose persona identities in the Phase 2 packet', () => {
    const run = runFixture();
    const packet = buildAnonymizedPhasePacket(run);
    const prompt = buildPhase2Prompt(run);
    expect(packet).toContain('Member A');
    expect(packet).not.toContain('Ada Lovelace');
    expect(packet).not.toContain('Grace Hopper');
    expect(prompt).not.toContain('Ada Lovelace');
    expect(prompt).toContain('STANCE: <candidate-id | abstain>');
  });

  it('parses and equally tallies final stances', () => {
    const ship = parseStance('STANCE: ship\nCONFIDENCE: high\nDEALBREAKER: no');
    const wait = parseStance('STANCE: wait\nCONFIDENCE: low\nDEALBREAKER: no');
    const tally = tallyStances([
      { seatId: 'a', stance: ship },
      { seatId: 'b', stance: ship },
      { seatId: 'c', stance: wait },
    ]);
    expect(tally.supportedOption).toBe('ship');
    expect(tally.options.ship.count).toBe(2);
  });
});
