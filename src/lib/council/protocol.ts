import type {
  CouncilMode,
  CouncilPhaseRecord,
  CouncilPhaseRecordStatus,
  CouncilRun,
  CouncilRunPhase,
  CouncilSeatSnapshot,
} from '@/types';

export const COUNCIL_PROTOCOL_VERSION = 1 as const;
export const COUNCIL_MAX_CALLS = 12;

export interface CouncilCallPlan {
  deliberatorCalls: number;
  chairCalls: 1;
  plannedCalls: number;
  fitsHardLimit: boolean;
}

export interface ParsedStance {
  stance: string;
  confidence: 'high' | 'medium' | 'low';
  dealbreaker: boolean;
}

export interface CouncilTally {
  totalEligibleSeats: number;
  threshold: number;
  options: Record<
    string,
    { count: number; seatIds: string[]; confidences: ParsedStance['confidence'][] }
  >;
  supportedOption?: string;
  hasDealbreaker: boolean;
}

export function buildCouncilCallPlan(
  mode: Exclude<CouncilMode, 'open_forum'>,
  deliberatorCount: number,
): CouncilCallPlan {
  const rounds = mode === 'guided_full' ? 3 : 2;
  const safeCount = Math.max(0, deliberatorCount);
  const deliberatorCalls = rounds * safeCount;
  const plannedCalls = deliberatorCalls + 1;

  return {
    deliberatorCalls,
    chairCalls: 1,
    plannedCalls,
    fitsHardLimit: plannedCalls <= COUNCIL_MAX_CALLS,
  };
}

export function getGuidedPhases(mode: Exclude<CouncilMode, 'open_forum'>): CouncilRunPhase[] {
  return mode === 'guided_full'
    ? ['phase_1', 'phase_2', 'phase_3', 'chair', 'complete']
    : ['phase_1', 'phase_2', 'chair', 'complete'];
}

export function nextGuidedPhase(
  mode: Exclude<CouncilMode, 'open_forum'>,
  phase: CouncilRunPhase,
): CouncilRunPhase {
  const phases: CouncilRunPhase[] = ['setup', ...getGuidedPhases(mode)];
  const index = phases.indexOf(phase);
  return phases[Math.min(index + 1, phases.length - 1)] || 'complete';
}

export function makeAnonymizedLabel(index: number): string {
  return `Member ${String.fromCharCode(65 + index)}`;
}

export function completedRecordFor(
  records: CouncilPhaseRecord[],
  phase: CouncilPhaseRecord['phase'],
  seatId: string,
): CouncilPhaseRecord | undefined {
  return [...records]
    .reverse()
    .find(
      (record) =>
        record.phase === phase && record.seatId === seatId && record.status === 'completed',
    );
}

export function isTerminalRecordStatus(status: CouncilPhaseRecordStatus): boolean {
  return status === 'completed' || status === 'failed';
}

function redactSpeakerIdentity(text: string, seat: CouncilSeatSnapshot): string {
  if (!text) return text;
  const aliases = [seat.personaName, seat.personaName.split(/\s+/).at(-1) || ''].filter(
    (alias) => alias.length > 2,
  );
  const escapedRole = seat.personaRole.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return aliases
    .reduce((redacted, alias) => {
      const escapedAlias = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return redacted.replace(
        new RegExp(`\\b${escapedAlias}\\b`, 'gi'),
        seat.anonymizedLabel || 'Member',
      );
    }, text)
    .replace(new RegExp(`\\b${escapedRole}\\b`, 'gi'), 'council member')
    .replace(/^\s*(?:\*\*)?\[[^\]]+\](?:\*\*)?\s*:?\s*/gm, '');
}

export function buildAnonymizedPhasePacket(run: CouncilRun): string {
  return run.seats
    .map((seat) => {
      const record = completedRecordFor(run.phaseRecords, 'phase_1', seat.id);
      const output = record
        ? redactSpeakerIdentity(record.output, seat)
        : '[This seat did not complete Phase 1.]';
      return `### ${seat.anonymizedLabel}\n${output}`;
    })
    .join('\n\n');
}

export function buildNamedAuditTranscript(run: CouncilRun): string {
  const phases: CouncilPhaseRecord['phase'][] = ['phase_1', 'phase_2'];
  if (run.mode === 'guided_full') phases.push('phase_3');

  return phases
    .map((phase) => {
      const heading = phase.replace('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
      const outputs = run.seats
        .map((seat) => {
          const record = [...run.phaseRecords]
            .reverse()
            .find(
              (item) =>
                item.phase === phase &&
                item.seatId === seat.id &&
                isTerminalRecordStatus(item.status),
            );
          const output = record?.output || `[${record?.status || 'not run'}]`;
          return `### ${seat.personaName}\n${output}`;
        })
        .join('\n\n');
      return `## ${heading}\n\n${outputs}`;
    })
    .join('\n\n');
}

export function parseStance(
  output: string,
  candidateIds?: Iterable<string>,
): ParsedStance | undefined {
  const stance = output
    .match(/^STANCE:\s*(.+?)\s*$/im)?.[1]
    ?.trim()
    .toLowerCase();
  const confidence = output.match(/^CONFIDENCE:\s*(high|medium|low)\s*$/im)?.[1]?.toLowerCase();
  const dealbreaker = output.match(/^DEALBREAKER:\s*(yes|no)\s*$/im)?.[1]?.toLowerCase();

  if (!stance || !confidence || !dealbreaker) return undefined;
  const allowedCandidates = candidateIds ? new Set(candidateIds) : undefined;
  if (allowedCandidates && stance !== 'abstain' && !allowedCandidates.has(stance)) return undefined;
  return {
    stance,
    confidence: confidence as ParsedStance['confidence'],
    dealbreaker: dealbreaker === 'yes',
  };
}

export function tallyStances(
  stances: Array<{ seatId: string; stance?: ParsedStance }>,
): CouncilTally {
  const parsed = stances.filter((entry): entry is { seatId: string; stance: ParsedStance } =>
    Boolean(entry.stance),
  );
  const eligible = parsed.filter((entry) => entry.stance.stance !== 'abstain');
  const options: CouncilTally['options'] = {};

  for (const entry of eligible) {
    const stance = entry.stance!;
    options[stance.stance] ||= { count: 0, seatIds: [], confidences: [] };
    options[stance.stance].count += 1;
    options[stance.stance].seatIds.push(entry.seatId);
    options[stance.stance].confidences.push(stance.confidence);
  }

  const totalEligibleSeats = eligible.length;
  const threshold = totalEligibleSeats === 0 ? 0 : Math.ceil((totalEligibleSeats * 2) / 3);
  const candidate = Object.entries(options).sort(([, a], [, b]) => b.count - a.count)[0];
  const hasDealbreaker = parsed.some(
    (entry) => entry.stance?.dealbreaker && entry.stance.stance !== candidate?.[0],
  );
  const supportedOption =
    candidate && candidate[1].count >= threshold && !hasDealbreaker ? candidate[0] : undefined;

  return { totalEligibleSeats, threshold, options, supportedOption, hasDealbreaker };
}
