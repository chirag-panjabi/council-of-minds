import { describe, expect, it } from 'vitest';
import type { CouncilRun, CouncilSeatSnapshot } from '@/types';
import {
  buildAnonymizedPhasePacket,
  buildCouncilCallPlan,
  completedRecordFor,
  parseStance,
  tallyStances,
} from '@/lib/council/protocol';
import {
  buildPhase1Prompt,
  buildPhase2Prompt,
  buildPhase3Prompt,
  buildRepairPrompt,
} from '@/lib/council/prompts';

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

  it('keeps the authorized context boundary for independent and final phases', () => {
    const run = runFixture();
    const phase1 = buildPhase1Prompt(run);
    const phase3 = buildPhase3Prompt(run, seats[0]);

    expect(phase1).not.toContain('Ada Lovelace recommends ship.');
    expect(phase1).not.toContain('Grace Hopper recommends wait.');
    expect(phase3).toContain('Ada Lovelace recommends ship.');
    expect(phase3).not.toContain('Grace Hopper recommends wait.');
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

  it('uses the latest completed stance after a repair and rejects unknown candidates', () => {
    const run = runFixture();
    run.phaseRecords.push(
      {
        id: 'r2a',
        phase: 'phase_2',
        seatId: 'seat-a',
        speakerPersonaId: 'a',
        status: 'completed',
        promptVersion: 1,
        systemPrompt: '',
        userPrompt: '',
        output: 'STANCE: invented\nCONFIDENCE: high\nDEALBREAKER: no',
      },
      {
        id: 'r2a-repair',
        phase: 'phase_2',
        seatId: 'seat-a',
        speakerPersonaId: 'a',
        status: 'completed',
        promptVersion: 1,
        systemPrompt: '',
        userPrompt: '',
        output: 'STANCE: ship\nCONFIDENCE: high\nDEALBREAKER: no',
        repairOfRecordId: 'r2a',
      },
    );

    expect(completedRecordFor(run.phaseRecords, 'phase_2', 'seat-a')?.id).toBe('r2a-repair');
    expect(
      parseStance('STANCE: invented\nCONFIDENCE: high\nDEALBREAKER: no', ['ship', 'wait']),
    ).toBeUndefined();
    const repair = buildRepairPrompt(run, 'STANCE: invented', 'STANCE');
    expect(repair).toContain('- ship: Ship');
    expect(repair).toContain('Return exactly these three lines and nothing else.');
  });

  it('does not support an option when an abstaining seat raises a dealbreaker', () => {
    const ship = parseStance('STANCE: ship\nCONFIDENCE: high\nDEALBREAKER: no');
    const abstain = parseStance('STANCE: abstain\nCONFIDENCE: low\nDEALBREAKER: yes');
    const tally = tallyStances([
      { seatId: 'a', stance: ship },
      { seatId: 'b', stance: ship },
      { seatId: 'c', stance: abstain },
    ]);
    expect(tally.hasDealbreaker).toBe(true);
    expect(tally.supportedOption).toBeUndefined();
  });
});
