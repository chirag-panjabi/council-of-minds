'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle,
  Brain,
  CheckCircle2,
  CircleStop,
  Play,
  Plus,
  RotateCcw,
} from 'lucide-react';
import { db, DEFAULT_SYNTHESIZER_ID } from '@/lib/db';
import type {
  ChatMessage,
  ChatSession,
  CouncilDecisionBriefSnapshot,
  CouncilMode,
  CouncilPhaseRecord,
  CouncilRun,
  CouncilRunPhase,
  CouncilSeatSnapshot,
  ModelProvider,
  Persona,
} from '@/types';
import { DynamicModelSelector } from '@/components/ui/DynamicModelSelector';
import { EgressDisclosureModal } from '@/components/chat/EgressDisclosureModal';
import { cleanSpeakerPrefix } from '@/lib/utils/formatters';
import {
  buildCouncilCallPlan,
  isTerminalRecordStatus,
  makeAnonymizedLabel,
  nextGuidedPhase,
  parseStance,
} from '@/lib/council/protocol';
import { buildRepairPrompt, compileCouncilPrompt } from '@/lib/council/prompts';

interface GuidedCouncilWorkspaceProps {
  chatId: string;
  chatSession?: ChatSession;
  personas: Persona[];
  initialQuestion?: string;
}

type SeatRouting = { provider: ModelProvider; model: string };

const CLOUD_PROVIDERS: ModelProvider[] = ['openai', 'anthropic', 'gemini', 'openrouter'];
const GUIDED_MIN_SEATS = 2;
const GUIDED_MAX_SEATS = 4;
const RUN_LEASE_DURATION_MS = 90_000;
const RUN_LEASE_RENEWAL_MS = 25_000;

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function inferProvider(model: string, fallback: ModelProvider): ModelProvider {
  if (model.startsWith('gemini')) return 'gemini';
  if (model.startsWith('claude')) return 'anthropic';
  if (model.startsWith('ollama') || model.includes(':') || model.includes('llama')) return 'ollama';
  if (model.startsWith('openrouter') || model.includes('/')) return 'openrouter';
  if (model.startsWith('mock')) return 'mock';
  if (model.startsWith('gpt') || model.startsWith('o1') || model.startsWith('o3')) return 'openai';
  return fallback;
}

function outputLimitForPhase(phase: CouncilPhaseRecord['phase']): number {
  if (phase === 'phase_1') return 1400;
  if (phase === 'phase_2') return 1100;
  if (phase === 'phase_3') return 600;
  return 1800;
}

function phaseLabel(phase: CouncilRunPhase): string {
  return phase === 'phase_1'
    ? 'Phase 1 · Independent analysis'
    : phase === 'phase_2'
      ? 'Phase 2 · Anonymous cross-examination'
      : phase === 'phase_3'
        ? 'Phase 3 · Final stances'
        : phase === 'chair'
          ? 'Chair verdict'
          : phase === 'complete'
            ? 'Completed'
            : 'Setup';
}

function parseCandidates(value: string): CouncilDecisionBriefSnapshot['candidates'] {
  const candidates = value
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [id, ...labelParts] = line.split(':');
      const normalizedId = id
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, '-');
      const label = labelParts.join(':').trim();
      return normalizedId && label ? { id: normalizedId, label } : undefined;
    })
    .filter((candidate): candidate is NonNullable<typeof candidate> => Boolean(candidate));

  return Array.from(new Map(candidates.map((candidate) => [candidate.id, candidate])).values());
}

function buildSeatSnapshot(
  persona: Persona,
  kind: CouncilSeatSnapshot['kind'],
  routing: SeatRouting,
  index?: number,
): CouncilSeatSnapshot {
  return {
    id: makeId(kind === 'chair' ? 'chair' : 'seat'),
    kind,
    personaId: persona.id,
    personaName: persona.name,
    personaRole: persona.role || 'Council member',
    personaSystemPrompt: persona.systemPrompt || '',
    provider: routing.provider,
    model: routing.model,
    anonymizedLabel: kind === 'deliberator' ? makeAnonymizedLabel(index || 0) : undefined,
  };
}

export function GuidedCouncilWorkspace({
  chatId,
  chatSession,
  personas,
  initialQuestion,
}: GuidedCouncilWorkspaceProps) {
  const persistedLatestRun = useLiveQuery(async () => {
    const runs = await db.councilRuns.where('chatId').equals(chatId).toArray();
    return runs.sort((a, b) => b.updatedAt - a.updatedAt)[0];
  }, [chatId]);

  const defaultProvider = useMemo<ModelProvider>(() => {
    if (typeof window === 'undefined') return 'openai';
    return (localStorage.getItem('framework-engine:default-provider') as ModelProvider) || 'openai';
  }, []);
  const defaultModel = useMemo(() => {
    if (typeof window === 'undefined') return 'gpt-4o';
    return localStorage.getItem('framework-engine:default-model') || 'gpt-4o';
  }, []);
  const defaultRouting = useMemo<SeatRouting>(
    () => ({ provider: inferProvider(defaultModel, defaultProvider), model: defaultModel }),
    [defaultModel, defaultProvider],
  );

  const startingPanel = useMemo(
    () =>
      (chatSession?.personaIds || [])
        .filter((id) => personas.some((persona) => persona.id === id))
        .slice(0, GUIDED_MAX_SEATS),
    [chatSession?.personaIds, personas],
  );
  const [panelIds, setPanelIds] = useState<string[]>(startingPanel);
  const [chairId, setChairId] = useState('');
  const [mode, setMode] = useState<Exclude<CouncilMode, 'open_forum'>>(
    chatSession?.councilMode === 'guided_full' ? 'guided_full' : 'guided_quick',
  );
  const [callBudget, setCallBudget] = useState(chatSession?.councilCallBudget || 6);
  const [question, setQuestion] = useState(initialQuestion || '');
  const [objective, setObjective] = useState('');
  const [constraints, setConstraints] = useState('');
  const [successMeasures, setSuccessMeasures] = useState('');
  const [deadline, setDeadline] = useState('');
  const [candidateText, setCandidateText] = useState('');
  const [supportingMaterial, setSupportingMaterial] = useState('');
  const [isIncognito, setIsIncognito] = useState(false);
  const [routingByPersona, setRoutingByPersona] = useState<Record<string, SeatRouting>>({});
  const [configurationError, setConfigurationError] = useState<string | null>(null);
  const [egressOpen, setEgressOpen] = useState(false);
  const [runConfirmationOpen, setRunConfirmationOpen] = useState(false);
  const abortControllerRef = useRef<AbortController | null>(null);
  const runnerRef = useRef(false);
  const runnerIdRef = useRef<string | null>(null);
  const incognitoRunRef = useRef<CouncilRun | null>(null);
  const [incognitoRun, setIncognitoRun] = useState<CouncilRun | undefined>();
  const [dismissedRunId, setDismissedRunId] = useState<string | null>(null);
  const hasAppliedInitialQuestionRef = useRef(false);
  const decisionQuestionRef = useRef<HTMLTextAreaElement | null>(null);
  const leaseTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  if (!runnerIdRef.current) runnerIdRef.current = makeId('runner');
  const latestRun = incognitoRun || persistedLatestRun;
  const visibleRun = latestRun?.id === dismissedRunId ? undefined : latestRun;

  const resolveRouting = useCallback(
    (personaId: string): SeatRouting => routingByPersona[personaId] || defaultRouting,
    [defaultRouting, routingByPersona],
  );

  const isInMemoryRun = useCallback((runId: string) => incognitoRunRef.current?.id === runId, []);

  const readRun = useCallback(
    async (runId: string) =>
      isInMemoryRun(runId) ? incognitoRunRef.current : db.councilRuns.get(runId),
    [isInMemoryRun],
  );

  const writeRun = useCallback(
    async (run: CouncilRun) => {
      if (isInMemoryRun(run.id)) {
        incognitoRunRef.current = run;
        setIncognitoRun(run);
        return;
      }
      await db.councilRuns.put(run);
    },
    [isInMemoryRun],
  );

  const panel = useMemo(
    () => personas.filter((persona) => panelIds.includes(persona.id)),
    [personas, panelIds],
  );
  const availableChairs = useMemo(
    () => personas.filter((persona) => !panelIds.includes(persona.id)),
    [personas, panelIds],
  );
  const chair = useMemo(
    () => personas.find((persona) => persona.id === chairId),
    [personas, chairId],
  );
  const plan = useMemo(() => buildCouncilCallPlan(mode, panel.length), [mode, panel.length]);

  useEffect(() => {
    if (startingPanel.length && panelIds.length === 0) setPanelIds(startingPanel);
  }, [panelIds.length, startingPanel]);

  useEffect(() => {
    if (hasAppliedInitialQuestionRef.current || !initialQuestion) return;
    setQuestion(initialQuestion);
    hasAppliedInitialQuestionRef.current = true;
  }, [initialQuestion]);

  useEffect(() => {
    const preferredChairId = chatSession?.synthesizerId || DEFAULT_SYNTHESIZER_ID;
    if (
      !chairId ||
      panelIds.includes(chairId) ||
      !personas.some((persona) => persona.id === chairId)
    ) {
      const nextChair =
        personas.find(
          (persona) => persona.id === preferredChairId && !panelIds.includes(persona.id),
        ) || availableChairs[0];
      setChairId(nextChair?.id || '');
    }
  }, [availableChairs, chairId, chatSession?.synthesizerId, panelIds, personas]);

  useEffect(() => {
    setRoutingByPersona((previous) => {
      const next = { ...previous };
      [...panel, ...(chair ? [chair] : [])].forEach((persona) => {
        if (!next[persona.id]) {
          next[persona.id] = defaultRouting;
        }
      });
      return next;
    });
  }, [chair, defaultRouting, panel]);

  useEffect(() => {
    if (!latestRun || latestRun.status !== 'running' || runnerRef.current) return;
    void executeRun(latestRun.id);
    // executeRun is intentionally stable enough for restore: this only resumes unfinished calls.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [latestRun?.id, latestRun?.status]);

  useEffect(() => {
    if (!runConfirmationOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setRunConfirmationOpen(false);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [runConfirmationOpen]);

  const updateRun = useCallback(
    async (runId: string, updater: (run: CouncilRun) => CouncilRun) => {
      const current = await readRun(runId);
      if (!current) return undefined;
      const next = updater(current);
      next.updatedAt = Date.now();
      await writeRun(next);
      return next;
    },
    [readRun, writeRun],
  );

  const claimRunLease = useCallback(
    async (runId: string) => {
      if (isInMemoryRun(runId)) return true;
      const ownerId = runnerIdRef.current!;
      return db.transaction('rw', db.councilRuns, async () => {
        const run = await db.councilRuns.get(runId);
        const now = Date.now();
        if (!run || run.status !== 'running') return false;
        if (run.lease && run.lease.ownerId !== ownerId && run.lease.expiresAt > now) {
          return false;
        }
        await db.councilRuns.put({
          ...run,
          lease: { ownerId, expiresAt: now + RUN_LEASE_DURATION_MS },
          updatedAt: now,
        });
        return true;
      });
    },
    [isInMemoryRun],
  );

  const renewRunLease = useCallback(
    async (runId: string) => {
      if (isInMemoryRun(runId)) return;
      const ownerId = runnerIdRef.current!;
      await db.transaction('rw', db.councilRuns, async () => {
        const run = await db.councilRuns.get(runId);
        if (!run || run.lease?.ownerId !== ownerId) return;
        await db.councilRuns.put({
          ...run,
          lease: { ownerId, expiresAt: Date.now() + RUN_LEASE_DURATION_MS },
          updatedAt: Date.now(),
        });
      });
    },
    [isInMemoryRun],
  );

  const releaseRunLease = useCallback(
    async (runId: string) => {
      if (isInMemoryRun(runId)) return;
      const ownerId = runnerIdRef.current!;
      await db.transaction('rw', db.councilRuns, async () => {
        const run = await db.councilRuns.get(runId);
        if (!run || run.lease?.ownerId !== ownerId) return;
        await db.councilRuns.put({ ...run, lease: undefined, updatedAt: Date.now() });
      });
    },
    [isInMemoryRun],
  );

  const updatePhaseRecord = useCallback(
    async (runId: string, recordId: string, patch: Partial<CouncilPhaseRecord>) => {
      return updateRun(runId, (run) => ({
        ...run,
        phaseRecords: run.phaseRecords.map((record) =>
          record.id === recordId ? { ...record, ...patch } : record,
        ),
      }));
    },
    [updateRun],
  );

  const executeSeat = useCallback(
    async (
      runId: string,
      phase: CouncilPhaseRecord['phase'],
      seat: CouncilSeatSnapshot,
      promptOverride?: Pick<CouncilPhaseRecord, 'systemPrompt' | 'userPrompt'> & {
        repairOfRecordId?: string;
      },
    ): Promise<'completed' | 'failed' | 'cancelled' | 'blocked'> => {
      const current = await readRun(runId);
      if (!current || current.status !== 'running') return 'blocked';
      if (current.budget.used >= current.budget.limit) return 'blocked';
      const persistTranscript = !isInMemoryRun(runId);

      const { systemPrompt, userPrompt } =
        promptOverride || compileCouncilPrompt(current, phase, seat);
      const recordId = makeId('phase');
      const messageId = makeId('msg');
      const now = Date.now();
      const record: CouncilPhaseRecord = {
        id: recordId,
        phase,
        seatId: seat.id,
        speakerPersonaId: seat.personaId,
        status: 'running',
        promptVersion: 1,
        systemPrompt,
        userPrompt,
        output: '',
        messageId,
        repairOfRecordId: promptOverride?.repairOfRecordId,
        startedAt: now,
      };
      const pendingMessage: ChatMessage = {
        id: messageId,
        chatId: current.chatId,
        personaId: seat.personaId,
        role: phase === 'chair' ? 'synthesizer' : 'assistant',
        content: 'Thinking…',
        model: seat.model,
        timestamp: now,
        councilRunId: current.id,
        councilPhase: phase,
        councilSeatId: seat.id,
        isCouncilAudit: phase === 'chair',
      };

      await updateRun(runId, (run) => ({
        ...run,
        budget: { ...run.budget, used: run.budget.used + 1 },
        phaseRecords: [...run.phaseRecords, record],
      }));
      if (persistTranscript) await db.messages.add(pendingMessage);

      let fullContent = '';
      let promptTokens = 0;
      let completionTokens = 0;
      try {
        const apiKey =
          typeof window === 'undefined'
            ? ''
            : localStorage.getItem(`framework-engine:api-key:${seat.provider}`) || '';
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
          'x-provider': seat.provider,
          'x-api-key': apiKey,
        };
        if (seat.provider === 'ollama' && typeof window !== 'undefined') {
          headers['x-ollama-url'] =
            localStorage.getItem('framework-engine:ollama-url') || 'http://localhost:11434';
        }

        abortControllerRef.current = new AbortController();
        const response = await fetch('/api/chat', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            model: seat.model,
            systemPrompt,
            messages: [{ role: 'user', content: userPrompt }],
            maxOutputTokens: outputLimitForPhase(phase),
            allowFallbacks: false,
          }),
          signal: abortControllerRef.current.signal,
        });
        if (!response.ok) throw new Error(await response.text());

        const reader = response.body?.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        while (reader) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() || '';
          for (const line of lines) {
            const data = line.trim();
            if (!data.startsWith('data: ')) continue;
            const payload = data.slice(6);
            if (payload === '[DONE]') continue;
            try {
              const parsed = JSON.parse(payload);
              if (parsed.text) fullContent += parsed.text;
              if (parsed.usage) {
                promptTokens = parsed.usage.promptTokens || promptTokens;
                completionTokens = parsed.usage.completionTokens || completionTokens;
              }
            } catch {
              // Ignore malformed SSE data and continue the current stream.
            }
          }

          const displayContent = cleanSpeakerPrefix(fullContent).trim() || 'Thinking…';
          if (persistTranscript) await db.messages.update(messageId, { content: displayContent });
          await updatePhaseRecord(runId, recordId, { output: displayContent });
        }

        const output =
          cleanSpeakerPrefix(fullContent).trim() || 'No content generated by the model.';
        if (persistTranscript) await db.messages.update(messageId, { content: output });
        await updatePhaseRecord(runId, recordId, {
          status: 'completed',
          output,
          promptTokens,
          completionTokens,
          completedAt: Date.now(),
        });
        if (promptTokens || completionTokens) {
          if (persistTranscript)
            await db.usage.add({
              id: makeId('usage'),
              chatId: current.chatId,
              personaId: seat.personaId,
              councilRunId: current.id,
              model: seat.model,
              promptTokens,
              completionTokens,
              timestamp: Date.now(),
            });
        }
        return 'completed';
      } catch (error: any) {
        const isAborted = error?.name === 'AbortError' || error?.message?.includes('aborted');
        const content = isAborted
          ? '(Turn stopped by user)'
          : `Provider request failed: ${(error?.message || 'Unknown error').slice(0, 180)}`;
        if (persistTranscript) {
          await db.messages.update(messageId, {
            content,
            isError: !isAborted,
            errorDetails: isAborted ? undefined : error?.message,
          });
        }
        await updatePhaseRecord(runId, recordId, {
          status: isAborted ? 'cancelled' : 'failed',
          output: content,
          errorDetails: isAborted ? undefined : error?.message,
          completedAt: Date.now(),
        });
        return isAborted ? 'cancelled' : 'failed';
      } finally {
        abortControllerRef.current = null;
      }
    },
    [isInMemoryRun, readRun, updatePhaseRecord, updateRun],
  );

  const executeRun = useCallback(
    async (runId: string) => {
      if (runnerRef.current) return;
      runnerRef.current = true;
      if (!(await claimRunLease(runId))) {
        setConfigurationError('This Council run is already active in another browser tab.');
        runnerRef.current = false;
        return;
      }
      leaseTimerRef.current = setInterval(() => {
        void renewRunLease(runId);
      }, RUN_LEASE_RENEWAL_MS);
      try {
        while (true) {
          const current = await readRun(runId);
          if (!current || current.status !== 'running') break;
          if (current.phase === 'complete') {
            await updateRun(runId, (run) => ({
              ...run,
              status: 'completed',
              completedAt: Date.now(),
            }));
            break;
          }
          if (current.budget.used >= current.budget.limit) {
            await updateRun(runId, (run) => ({ ...run, status: 'paused' }));
            break;
          }

          const phase = current.phase;
          const seats = phase === 'chair' ? [current.chair] : current.seats;
          let shouldPause = false;
          let terminalFailure = false;
          for (const seat of seats) {
            const refreshed = await readRun(runId);
            if (!refreshed || refreshed.status !== 'running') {
              shouldPause = true;
              break;
            }
            const prior = [...refreshed.phaseRecords]
              .reverse()
              .find((record) => record.phase === phase && record.seatId === seat.id);
            const isFinalStancePhase =
              refreshed.decisionBrief.candidates?.length &&
              (phase === 'phase_3' || (phase === 'phase_2' && refreshed.mode === 'guided_quick'));
            const candidateIds = refreshed.decisionBrief.candidates?.map(
              (candidate) => candidate.id,
            );
            const repairSourceId = prior?.repairOfRecordId || prior?.id;
            const hasUsedRepair = Boolean(
              repairSourceId &&
              refreshed.phaseRecords.some((record) => record.repairOfRecordId === repairSourceId),
            );
            const needsStanceRepair = Boolean(
              isFinalStancePhase &&
              prior?.status === 'completed' &&
              !parseStance(prior.output, candidateIds) &&
              !hasUsedRepair,
            );
            if (prior && isTerminalRecordStatus(prior.status) && !needsStanceRepair) continue;
            if (prior?.status === 'running') {
              await updatePhaseRecord(runId, prior.id, {
                status: 'cancelled',
                completedAt: Date.now(),
              });
            }
            const repairPrompt =
              needsStanceRepair && prior
                ? {
                    systemPrompt: prior.systemPrompt,
                    userPrompt: buildRepairPrompt(
                      refreshed,
                      prior.output,
                      'STANCE, CONFIDENCE, and DEALBREAKER',
                    ),
                    repairOfRecordId: repairSourceId,
                  }
                : undefined;
            const isRepair = Boolean(repairPrompt);
            const result = await executeSeat(
              runId,
              phase as CouncilPhaseRecord['phase'],
              seat,
              repairPrompt,
            );
            if (result === 'cancelled' || result === 'blocked') {
              shouldPause = true;
              break;
            }
            if (result === 'failed' && phase === 'chair') {
              await updateRun(runId, (run) => ({ ...run, status: 'failed' }));
              shouldPause = true;
              terminalFailure = true;
              break;
            }
            if (isRepair) {
              // A repair is a separately approved, budgeted inference. Pause again so the
              // user retains that approval boundary if more than one seat needs correction.
              shouldPause = true;
              break;
            }
          }
          if (shouldPause) {
            if (terminalFailure) break;
            const latest = await readRun(runId);
            if (!latest || latest.status === 'cancelled') break;
            await updateRun(runId, (run) => ({ ...run, status: 'paused' }));
            break;
          }

          const afterPhase = await readRun(runId);
          if (!afterPhase || afterPhase.status !== 'running') break;
          const mustValidateStances =
            afterPhase.decisionBrief.candidates?.length &&
            (afterPhase.phase === 'phase_3' ||
              (afterPhase.phase === 'phase_2' && afterPhase.mode === 'guided_quick'));
          const malformedStances = mustValidateStances
            ? afterPhase.seats
                .map((seat) => {
                  const latest = [...afterPhase.phaseRecords]
                    .reverse()
                    .find(
                      (record) => record.phase === afterPhase.phase && record.seatId === seat.id,
                    );
                  return { seat, record: latest };
                })
                .filter(
                  ({ record }) =>
                    record?.status === 'completed' &&
                    !parseStance(
                      record.output,
                      afterPhase.decisionBrief.candidates?.map((candidate) => candidate.id),
                    ),
                )
            : [];
          const repairableStances = malformedStances.filter(({ record }) => {
            const sourceId = record?.repairOfRecordId || record?.id;
            return Boolean(
              sourceId &&
              !afterPhase.phaseRecords.some((candidate) => candidate.repairOfRecordId === sourceId),
            );
          });
          if (repairableStances.length && afterPhase.budget.used < afterPhase.budget.limit) {
            await updateRun(runId, (run) => ({ ...run, status: 'paused' }));
            break;
          }
          for (const { record } of malformedStances) {
            if (!record) continue;
            await updatePhaseRecord(runId, record.id, {
              status: 'failed',
              errorDetails:
                'Final stance was not parseable against the supplied candidates and no further repair is available.',
              completedAt: Date.now(),
            });
          }
          const next = nextGuidedPhase(afterPhase.mode, afterPhase.phase);
          if (next === 'complete') {
            await updateRun(runId, (run) => ({
              ...run,
              phase: 'complete',
              status: 'completed',
              completedAt: Date.now(),
            }));
            break;
          }
          await updateRun(runId, (run) => ({ ...run, phase: next }));
        }
      } finally {
        if (leaseTimerRef.current) clearInterval(leaseTimerRef.current);
        leaseTimerRef.current = null;
        await releaseRunLease(runId);
        runnerRef.current = false;
      }
    },
    [claimRunLease, executeSeat, readRun, releaseRunLease, renewRunLease, updateRun],
  );

  const persistSessionSetup = useCallback(
    async (
      nextMode: Exclude<CouncilMode, 'open_forum'>,
      nextBudget: number,
      nextPanelIds: string[],
      nextChairId: string,
    ) => {
      await db.chats.update(chatId, {
        councilMode: nextMode,
        councilCallBudget: nextBudget,
        personaIds: nextPanelIds,
        synthesizerId: nextChairId,
        updatedAt: Date.now(),
      });
    },
    [chatId],
  );

  const createRun = useCallback(
    async (confirmed = false) => {
      setConfigurationError(null);
      if (!question.trim()) {
        setConfigurationError('Add the decision or question the council should analyse.');
        return;
      }
      if (panel.length < GUIDED_MIN_SEATS || panel.length > GUIDED_MAX_SEATS) {
        setConfigurationError('Guided Deliberation requires between two and four deliberators.');
        return;
      }
      if (!chair || panel.some((seat) => seat.id === chair.id)) {
        setConfigurationError('Choose a Chair who is not on the deliberating panel.');
        return;
      }
      if (!plan.fitsHardLimit || plan.plannedCalls > callBudget) {
        setConfigurationError(
          `This ${mode === 'guided_full' ? 'Full' : 'Quick'} protocol needs ${plan.plannedCalls} calls. Increase the budget or change the panel/protocol.`,
        );
        return;
      }

      const selectedPeople = [...panel, chair];
      const missingKeyProviders = Array.from(
        new Set(
          selectedPeople
            .map((person) => resolveRouting(person.id).provider)
            .filter(
              (provider): provider is ModelProvider =>
                Boolean(provider) && CLOUD_PROVIDERS.includes(provider),
            )
            .filter(
              (provider) =>
                typeof window !== 'undefined' &&
                !localStorage.getItem(`framework-engine:api-key:${provider}`),
            ),
        ),
      );
      if (missingKeyProviders.length) {
        setConfigurationError(`Add API keys for: ${missingKeyProviders.join(', ')}.`);
        return;
      }

      const hasCloudSeat = selectedPeople.some((person) =>
        CLOUD_PROVIDERS.includes(resolveRouting(person.id).provider),
      );
      const acknowledged =
        typeof window !== 'undefined' &&
        localStorage.getItem('framework-engine:has_acknowledged_egress') === 'true';
      if (hasCloudSeat && !acknowledged) {
        setEgressOpen(true);
        return;
      }
      if (!confirmed) {
        setRunConfirmationOpen(true);
        return;
      }

      setDismissedRunId(null);
      const now = Date.now();
      const seats = panel.map((person, index) =>
        buildSeatSnapshot(person, 'deliberator', resolveRouting(person.id), index),
      );
      const chairSeat = buildSeatSnapshot(chair, 'chair', resolveRouting(chair.id));
      const decisionBrief: CouncilDecisionBriefSnapshot = {
        question: question.trim(),
        objective: objective.trim() || undefined,
        constraints: constraints.trim() || undefined,
        successMeasures: successMeasures.trim() || undefined,
        deadline: deadline.trim() || undefined,
        attachmentsSummary: supportingMaterial.trim() || undefined,
        candidates: parseCandidates(candidateText),
      };
      const run: CouncilRun = {
        id: makeId('run'),
        chatId,
        protocolVersion: 1,
        mode,
        status: 'running',
        phase: 'phase_1',
        decisionBrief,
        seats,
        chair: chairSeat,
        budget: { limit: callBudget, planned: plan.plannedCalls, used: 0 },
        phaseRecords: [],
        createdAt: now,
        updatedAt: now,
      };

      if (isIncognito) {
        incognitoRunRef.current = run;
        setIncognitoRun(run);
      } else {
        await persistSessionSetup(mode, callBudget, panelIds, chair.id);
        await db.councilRuns.add(run);
        await db.messages.add({
          id: makeId('brief'),
          chatId,
          role: 'user',
          content: `Guided decision brief\n\n${decisionBrief.question}${decisionBrief.objective ? `\n\nDesired outcome: ${decisionBrief.objective}` : ''}${decisionBrief.constraints ? `\n\nConstraints: ${decisionBrief.constraints}` : ''}${decisionBrief.attachmentsSummary ? `\n\nSupporting material: ${decisionBrief.attachmentsSummary}` : ''}`,
          timestamp: now,
          councilRunId: run.id,
          councilPhase: 'setup',
          isCouncilAudit: true,
        });
        await db.chats.update(chatId, {
          title: `Council: ${decisionBrief.question.slice(0, 72)}`,
          updatedAt: Date.now(),
        });
      }
      void executeRun(run.id);
    },
    [
      callBudget,
      candidateText,
      chair,
      constraints,
      deadline,
      executeRun,
      mode,
      objective,
      panel,
      panelIds,
      persistSessionSetup,
      plan.fitsHardLimit,
      plan.plannedCalls,
      question,
      resolveRouting,
      successMeasures,
      supportingMaterial,
      isIncognito,
    ],
  );

  const resumeRun = async () => {
    if (!latestRun) return;
    await updateRun(latestRun.id, (run) => ({ ...run, status: 'running' }));
    void executeRun(latestRun.id);
  };

  const pauseRun = () => abortControllerRef.current?.abort();

  const cancelRun = async () => {
    if (!latestRun) return;
    await updateRun(latestRun.id, (run) => ({ ...run, status: 'cancelled' }));
    abortControllerRef.current?.abort();
  };

  const togglePanelSeat = (personaId: string) => {
    setPanelIds((current) =>
      current.includes(personaId)
        ? current.filter((id) => id !== personaId)
        : current.length >= GUIDED_MAX_SEATS
          ? current
          : [...current, personaId],
    );
  };

  const updateRouting = (personaId: string, model: string, provider: ModelProvider) => {
    setRoutingByPersona((current) => ({ ...current, [personaId]: { model, provider } }));
  };

  const switchToOpenForum = async () => {
    await db.chats.update(chatId, { councilMode: 'open_forum', updatedAt: Date.now() });
  };

  const prepareAnotherDecision = () => {
    if (visibleRun) setDismissedRunId(visibleRun.id);
    setConfigurationError(null);
    setQuestion('');
    setObjective('');
    setConstraints('');
    setSuccessMeasures('');
    setDeadline('');
    setCandidateText('');
    setSupportingMaterial('');
    requestAnimationFrame(() => decisionQuestionRef.current?.focus());
  };

  const isRunning = visibleRun?.status === 'running';
  const activeRun =
    visibleRun &&
    visibleRun.status !== 'completed' &&
    visibleRun.status !== 'cancelled' &&
    visibleRun.status !== 'failed'
      ? visibleRun
      : undefined;
  const repairPending = Boolean(
    activeRun?.status === 'paused' &&
    activeRun.decisionBrief.candidates?.length &&
    activeRun.seats.some((seat) => {
      const finalPhase = activeRun.mode === 'guided_full' ? 'phase_3' : 'phase_2';
      const latest = [...activeRun.phaseRecords]
        .reverse()
        .find((record) => record.phase === finalPhase && record.seatId === seat.id);
      const sourceId = latest?.repairOfRecordId || latest?.id;
      return Boolean(
        latest?.status === 'completed' &&
        !parseStance(
          latest.output,
          activeRun.decisionBrief.candidates?.map((candidate) => candidate.id),
        ) &&
        sourceId &&
        !activeRun.phaseRecords.some((record) => record.repairOfRecordId === sourceId),
      );
    }),
  );

  return (
    <div className="flex min-h-screen flex-col bg-[var(--color-paper)]">
      <header className="border-b border-[var(--color-border-hairline)] bg-[var(--color-paper-2)] px-6 py-4">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--color-accent)] bg-[var(--color-accent-subtle)] text-[var(--color-accent)]">
              <Brain className="h-4 w-4" />
            </div>
            <div>
              <h1 className="font-display text-lg text-[var(--color-ink)]">Guided Deliberation</h1>
              <p className="font-mono text-[11px] text-[var(--color-ink-muted)]">
                Independent analysis · anonymous challenge · independent Chair
              </p>
            </div>
          </div>
          {visibleRun && (
            <div
              className="rounded border border-[var(--color-border)] bg-[var(--color-paper)] px-3 py-1.5 font-mono text-[11px] text-[var(--color-ink-muted)]"
              role="status"
              aria-live="polite"
            >
              {phaseLabel(visibleRun.phase)} · {visibleRun.budget.used}/{visibleRun.budget.limit}{' '}
              calls used
            </div>
          )}
        </div>
      </header>

      <main className="mx-auto grid w-full max-w-6xl gap-6 p-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <section className="space-y-5">
          {!activeRun && (
            <div className="shadow-xs space-y-5 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-paper-2)] p-5">
              <div>
                <h2 className="font-display text-xl text-[var(--color-ink)]">Decision brief</h2>
                <p className="mt-1 text-sm text-[var(--color-ink-muted)]">
                  Every seat begins from this same brief. Peer arguments arrive only in the
                  anonymous challenge phase.
                </p>
              </div>
              <label htmlFor="guided-decision-question" className="sr-only">
                Decision or question for the Council
              </label>
              <textarea
                id="guided-decision-question"
                ref={decisionQuestionRef}
                value={question}
                onChange={(event) => setQuestion(event.target.value)}
                rows={3}
                placeholder="What decision or question should the council analyse?"
                className="w-full rounded border border-[var(--color-border)] bg-[var(--color-paper)] p-3 text-sm text-[var(--color-ink)] outline-none focus:border-[var(--color-focus)]"
              />
              <div className="grid gap-3 md:grid-cols-2">
                <label className="sr-only" htmlFor="guided-objective">
                  Desired outcome
                </label>
                <textarea
                  id="guided-objective"
                  value={objective}
                  onChange={(event) => setObjective(event.target.value)}
                  rows={3}
                  placeholder="Desired outcome (optional)"
                  className="w-full rounded border border-[var(--color-border)] bg-[var(--color-paper)] p-3 text-sm text-[var(--color-ink)] outline-none focus:border-[var(--color-focus)]"
                />
                <label className="sr-only" htmlFor="guided-constraints">
                  Constraints, facts, or non-negotiables
                </label>
                <textarea
                  id="guided-constraints"
                  value={constraints}
                  onChange={(event) => setConstraints(event.target.value)}
                  rows={3}
                  placeholder="Constraints, facts, or non-negotiables (optional)"
                  className="w-full rounded border border-[var(--color-border)] bg-[var(--color-paper)] p-3 text-sm text-[var(--color-ink)] outline-none focus:border-[var(--color-focus)]"
                />
                <label className="sr-only" htmlFor="guided-success-measures">
                  Success measures
                </label>
                <input
                  id="guided-success-measures"
                  value={successMeasures}
                  onChange={(event) => setSuccessMeasures(event.target.value)}
                  placeholder="Success measures (optional)"
                  className="rounded border border-[var(--color-border)] bg-[var(--color-paper)] px-3 py-2 text-sm text-[var(--color-ink)] outline-none focus:border-[var(--color-focus)]"
                />
                <label className="sr-only" htmlFor="guided-deadline">
                  Decision deadline
                </label>
                <input
                  id="guided-deadline"
                  value={deadline}
                  onChange={(event) => setDeadline(event.target.value)}
                  placeholder="Decision deadline (optional)"
                  className="rounded border border-[var(--color-border)] bg-[var(--color-paper)] px-3 py-2 text-sm text-[var(--color-ink)] outline-none focus:border-[var(--color-focus)]"
                />
              </div>
              <label htmlFor="guided-candidates" className="sr-only">
                Optional decision candidates
              </label>
              <textarea
                id="guided-candidates"
                value={candidateText}
                onChange={(event) => setCandidateText(event.target.value)}
                rows={3}
                placeholder={
                  'Optional decision candidates, one per line\nship: Ship now\nwait: Defer'
                }
                className="w-full rounded border border-[var(--color-border)] bg-[var(--color-paper)] p-3 font-mono text-xs text-[var(--color-ink)] outline-none focus:border-[var(--color-focus)]"
              />
              <p className="text-xs text-[var(--color-ink-muted)]">
                Candidates enable an equal-seat tally. Without them, the Chair reports supported
                options or a genuine split.
              </p>
              <label htmlFor="guided-supporting-material" className="sr-only">
                Supporting material for the Council
              </label>
              <textarea
                id="guided-supporting-material"
                value={supportingMaterial}
                onChange={(event) => setSupportingMaterial(event.target.value)}
                rows={3}
                placeholder="Supporting material or source notes to include in the shared brief (optional)"
                className="w-full rounded border border-[var(--color-border)] bg-[var(--color-paper)] p-3 text-sm text-[var(--color-ink)] outline-none focus:border-[var(--color-focus)]"
              />
            </div>
          )}

          {visibleRun && (
            <div className="space-y-4">
              {visibleRun.phaseRecords.map((record) => {
                const seat = [...visibleRun.seats, visibleRun.chair].find(
                  (item) => item.id === record.seatId,
                );
                return (
                  <article
                    key={record.id}
                    className="shadow-xs rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-paper-2)] p-4"
                  >
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]">
                      <span className="font-semibold text-[var(--color-accent)]">
                        {record.phase === 'chair' ? 'Chair verdict' : phaseLabel(record.phase)}
                      </span>
                      <span className="text-[var(--color-ink-muted)]">
                        {seat?.personaName || 'Council seat'} · {record.status}
                      </span>
                    </div>
                    <div className="whitespace-pre-wrap text-sm leading-6 text-[var(--color-ink)]">
                      {record.output || 'Waiting for this seat…'}
                    </div>
                  </article>
                );
              })}
              {visibleRun.status === 'completed' && (
                <div className="flex items-center gap-2 rounded border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 className="h-4 w-4" /> Council verdict complete. Start another run
                  below to analyse a new decision.
                </div>
              )}
              {visibleRun.status === 'failed' && (
                <div className="flex items-center gap-2 rounded border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-700 dark:text-red-300">
                  <AlertTriangle className="h-4 w-4" /> The Chair verdict failed. The recorded
                  deliberation remains available for review.
                </div>
              )}
            </div>
          )}
        </section>

        <aside className="space-y-4">
          {!activeRun && (
            <div className="shadow-xs space-y-4 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-paper-2)] p-4">
              <div>
                <h2 className="font-display text-base text-[var(--color-ink)]">
                  Panel and protocol
                </h2>
                <p className="mt-1 text-xs text-[var(--color-ink-muted)]">
                  Choose 2–4 deliberators and a separate Chair.
                </p>
              </div>
              <label className="block font-mono text-xs text-[var(--color-ink-muted)]">
                Protocol
                <select
                  value={mode}
                  onChange={(event) =>
                    setMode(event.target.value as Exclude<CouncilMode, 'open_forum'>)
                  }
                  className="mt-1 w-full rounded border border-[var(--color-border)] bg-[var(--color-paper)] px-2 py-2 text-sm text-[var(--color-ink)]"
                >
                  <option value="guided_quick">Quick — 2 phases + Chair</option>
                  <option value="guided_full">Full — 3 phases + Chair</option>
                </select>
              </label>
              <div className="max-h-56 space-y-1 overflow-y-auto rounded border border-[var(--color-border-hairline)] bg-[var(--color-paper)] p-2">
                {personas
                  .filter((persona) => persona.id !== DEFAULT_SYNTHESIZER_ID)
                  .map((persona) => (
                    <label
                      key={persona.id}
                      className="flex cursor-pointer items-center gap-2 rounded px-1 py-1.5 text-xs hover:bg-[var(--color-paper-2)]"
                    >
                      <input
                        type="checkbox"
                        checked={panelIds.includes(persona.id)}
                        onChange={() => togglePanelSeat(persona.id)}
                        disabled={
                          !panelIds.includes(persona.id) && panelIds.length >= GUIDED_MAX_SEATS
                        }
                      />
                      <span className="min-w-0 truncate text-[var(--color-ink)]">
                        {persona.name}
                      </span>
                    </label>
                  ))}
              </div>
              <label className="block font-mono text-xs text-[var(--color-ink-muted)]">
                Independent Chair
                <select
                  value={chairId}
                  onChange={(event) => setChairId(event.target.value)}
                  className="mt-1 w-full rounded border border-[var(--color-border)] bg-[var(--color-paper)] px-2 py-2 text-sm text-[var(--color-ink)]"
                >
                  <option value="">Select a Chair</option>
                  {availableChairs.map((persona) => (
                    <option key={persona.id} value={persona.id}>
                      {persona.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block font-mono text-xs text-[var(--color-ink-muted)]">
                Call budget
                <select
                  value={callBudget}
                  onChange={(event) => setCallBudget(Number(event.target.value))}
                  className="mt-1 w-full rounded border border-[var(--color-border)] bg-[var(--color-paper)] px-2 py-2 text-sm text-[var(--color-ink)]"
                >
                  {Array.from({ length: 12 }, (_, index) => index + 1).map((count) => (
                    <option key={count} value={count}>
                      {count} calls
                    </option>
                  ))}
                </select>
              </label>
              <div
                className={`rounded border p-3 text-xs ${plan.fitsHardLimit && plan.plannedCalls <= callBudget ? 'border-[var(--color-accent)]/30 bg-[var(--color-accent-subtle)] text-[var(--color-ink)]' : 'border-[var(--color-warning)]/40 bg-[var(--color-warning)]/10 text-[var(--color-warning)]'}`}
              >
                <div className="font-mono font-semibold">
                  {plan.plannedCalls} visible calls planned
                </div>
                <p className="mt-1">
                  {plan.deliberatorCalls} deliberator calls + 1 independent Chair. Repairs use spare
                  budget only ({Math.max(0, callBudget - plan.plannedCalls)} remaining).
                </p>
              </div>
              <label className="flex items-start gap-2 rounded border border-[var(--color-border-hairline)] bg-[var(--color-paper)] p-3 text-xs text-[var(--color-ink-muted)]">
                <input
                  type="checkbox"
                  checked={isIncognito}
                  onChange={(event) => setIsIncognito(event.target.checked)}
                  className="mt-0.5"
                />
                <span>
                  Run in Incognito. This deliberation and its transcript stay only in this tab and
                  disappear when you leave or reload. Selected cloud providers still receive the
                  prompt for their calls.
                </span>
              </label>
              <button
                type="button"
                onClick={switchToOpenForum}
                className="w-full rounded border border-[var(--color-border)] bg-[var(--color-paper)] px-3 py-2 font-mono text-xs text-[var(--color-ink-muted)] hover:text-[var(--color-ink)]"
              >
                Use Open Forum instead
              </button>
            </div>
          )}

          {!activeRun && [...panel, ...(chair ? [chair] : [])].length > 0 && (
            <div className="shadow-xs space-y-3 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-paper-2)] p-4">
              <h2 className="font-display text-base text-[var(--color-ink)]">Seat routing</h2>
              {[...panel, ...(chair ? [chair] : [])].map((persona) => {
                const routing = resolveRouting(persona.id);
                return (
                  <div
                    key={persona.id}
                    className="space-y-1 border-b border-[var(--color-border-hairline)] pb-3 last:border-0 last:pb-0"
                  >
                    <div className="text-xs font-medium text-[var(--color-ink)]">
                      {persona.name}
                      {persona.id === chair?.id ? ' · Chair' : ''}
                    </div>
                    <DynamicModelSelector
                      value={routing.model}
                      onChange={(model, provider) => updateRouting(persona.id, model, provider)}
                      className="w-full"
                    />
                  </div>
                );
              })}
            </div>
          )}

          {configurationError && (
            <div
              role="alert"
              className="border-[var(--color-warning)]/40 bg-[var(--color-warning)]/10 flex gap-2 rounded border p-3 text-xs text-[var(--color-warning)]"
            >
              <AlertTriangle className="h-4 w-4 shrink-0" />
              {configurationError}
            </div>
          )}

          {activeRun ? (
            <div className="shadow-xs space-y-2 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-paper-2)] p-4">
              <div className="text-sm font-medium text-[var(--color-ink)]">
                {phaseLabel(activeRun.phase)}
              </div>
              <p className="text-xs text-[var(--color-ink-muted)]">
                {activeRun.status === 'paused'
                  ? repairPending
                    ? 'A final stance needs one schema-only repair. It will consume one remaining call.'
                    : 'The run is paused. Resuming executes only unfinished seats and consumes available call budget.'
                  : 'Exactly one model request is active at a time.'}
              </p>
              {isRunning ? (
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={pauseRun}
                    className="flex w-full items-center justify-center gap-2 rounded bg-[var(--color-warning)] px-3 py-2 font-mono text-xs font-semibold text-white"
                  >
                    <CircleStop className="h-4 w-4" /> Pause current call
                  </button>
                  <button
                    type="button"
                    onClick={() => void cancelRun()}
                    className="w-full rounded border border-red-500/40 px-3 py-2 font-mono text-xs font-semibold text-red-700 hover:bg-red-500/10 dark:text-red-300"
                  >
                    Cancel run
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={resumeRun}
                  disabled={activeRun.budget.used >= activeRun.budget.limit}
                  className="flex w-full items-center justify-center gap-2 rounded bg-[var(--color-accent)] px-3 py-2 font-mono text-xs font-semibold text-white disabled:opacity-40"
                >
                  <RotateCcw className="h-4 w-4" />{' '}
                  {repairPending ? 'Repair final stance' : 'Resume run'}
                </button>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => void createRun()}
              className="flex w-full items-center justify-center gap-2 rounded bg-[var(--color-accent)] px-4 py-3 text-sm font-semibold text-white hover:bg-[var(--color-accent-hover)]"
            >
              <Play className="h-4 w-4" /> Start guided deliberation
            </button>
          )}

          {visibleRun?.status === 'completed' && (
            <button
              type="button"
              onClick={prepareAnotherDecision}
              className="flex w-full items-center justify-center gap-2 rounded border border-[var(--color-border)] bg-[var(--color-paper)] px-3 py-2 font-mono text-xs text-[var(--color-ink)]"
            >
              <Plus className="h-4 w-4" /> Prepare another decision
            </button>
          )}
        </aside>
      </main>

      <EgressDisclosureModal
        isOpen={egressOpen}
        providerName="selected providers"
        onConfirm={() => {
          localStorage.setItem('framework-engine:has_acknowledged_egress', 'true');
          setEgressOpen(false);
          void createRun();
        }}
        onCancel={() => setEgressOpen(false)}
      />

      {runConfirmationOpen && (
        <div className="backdrop-blur-xs fixed inset-0 z-40 flex items-center justify-center bg-black/50 p-4">
          <div
            className="w-full max-w-lg space-y-4 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-paper)] p-5 shadow-xl"
            role="dialog"
            aria-modal="true"
            aria-labelledby="guided-run-confirmation-title"
          >
            <div>
              <h2
                id="guided-run-confirmation-title"
                className="font-display text-xl text-[var(--color-ink)]"
              >
                Confirm guided run
              </h2>
              <p className="mt-1 text-sm text-[var(--color-ink-muted)]">
                The following calls will be made sequentially. There are no hidden moderator or
                retry calls.
              </p>
            </div>
            <div className="rounded border border-[var(--color-border-hairline)] bg-[var(--color-paper-2)] p-3 text-xs text-[var(--color-ink)]">
              <div className="font-mono font-semibold">
                {plan.plannedCalls} planned / {callBudget} allowed
              </div>
              <div className="mt-1 text-[var(--color-ink-muted)]">
                {Math.max(0, callBudget - plan.plannedCalls)} call(s) remain available for explicit
                repairs.
              </div>
              <div className="mt-2 space-y-1">
                {[...panel, ...(chair ? [chair] : [])].map((persona) => {
                  const routing = resolveRouting(persona.id);
                  return (
                    <div key={persona.id}>
                      {persona.name}
                      {persona.id === chair?.id ? ' (Chair)' : ''} → {routing.provider} /{' '}
                      {routing.model}
                    </div>
                  );
                })}
              </div>
            </div>
            <p className="text-xs text-[var(--color-ink-muted)]">
              Provider pricing is not available for this exact mixed-model run. Your configured
              providers may charge for each listed call.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRunConfirmationOpen(false)}
                className="rounded border border-[var(--color-border)] bg-[var(--color-paper-2)] px-3 py-2 font-mono text-xs text-[var(--color-ink)]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setRunConfirmationOpen(false);
                  void createRun(true);
                }}
                className="rounded bg-[var(--color-accent)] px-3 py-2 font-mono text-xs font-semibold text-white"
              >
                Run {plan.plannedCalls} calls
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
