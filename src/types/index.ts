export type ModelProvider = 'openai' | 'anthropic' | 'gemini' | 'ollama' | 'openrouter' | 'mock';

export type CouncilMode = 'guided_quick' | 'guided_full' | 'open_forum';
export type CouncilRunStatus =
  'draft' | 'running' | 'paused' | 'completed' | 'cancelled' | 'failed';
export type CouncilRunPhase = 'setup' | 'phase_1' | 'phase_2' | 'phase_3' | 'chair' | 'complete';
export type CouncilPhaseRecordStatus = 'pending' | 'running' | 'completed' | 'failed' | 'cancelled';

export interface PersonaRevision {
  id: string;
  version: number;
  systemPrompt: string;
  role: string;
  description: string;
  updatedAt: number;
  changeNote?: string;
}

export interface PersonaRule {
  id: string;
  category: 'Tone' | 'Style' | 'Taboo' | 'Formatting' | string;
  content: string;
  enabled?: boolean;
}

export interface Persona {
  id: string;
  name: string;
  avatar?: string;
  role: string;
  description: string;
  systemPrompt: string;
  advancedRules?: PersonaRule[];
  tags: string[];
  isArchived: boolean;
  isSystem?: boolean;
  isCustom?: boolean;
  isFavorite?: boolean;
  welcomeMessage?: string;
  uiColor?: string;
  voiceId?: string;
  version?: number;
  revisionHistory?: PersonaRevision[];
  createdAt: number;
  updatedAt?: number;
}

export interface PersonaGroup {
  id: string;
  name: string;
  description: string;
  personaIds: string[];
  chairmanPersonaId?: string;
  skepticPersonaId?: string;
  synthesizerPersonaId?: string;
  roleAssignments?: Record<string, 'chairman' | 'skeptic' | 'synthesizer' | 'member'>;
  createdAt: number;
}

export interface ChatSession {
  id: string;
  title: string;
  type: '1-on-1' | 'council';
  groupId?: string;
  personaId?: string;
  personaIds?: string[];
  synthesizerId?: string;
  model?: string;
  provider?: ModelProvider;
  modelOverride?: string;
  contextRetention?: 'stateless' | 'summary' | 'hybrid' | 'infinite';
  turnExecutionMode?: 'round_robin' | 'dynamic_moderator' | 'free_dialectic';
  autoPilotCap?: number;
  councilMode?: CouncilMode;
  councilCallBudget?: number;
  createdAt: number;
  updatedAt: number;
}

export interface ChatMessage {
  id: string;
  chatId: string;
  personaId?: string; // Null if user message
  role: 'user' | 'assistant' | 'system' | 'synthesizer';
  content: string;
  reasoning?: string; // Separated raw reasoning tokens (<think>...</think>)
  model?: string;
  timestamp: number;
  isError?: boolean;
  errorDetails?: string; // Collapsible raw diagnostic JSON or stack trace
  councilRunId?: string;
  councilPhase?: CouncilRunPhase;
  councilSeatId?: string;
  isCouncilAudit?: boolean;
}

export interface MessageAttachment {
  id: string;
  messageId: string;
  name: string;
  type: string;
  size: number;
  data: string; // Base64 url string or blob preview
  createdAt: number;
}

export interface UsageRecord {
  id: string;
  chatId: string;
  personaId?: string;
  model: string;
  promptTokens: number;
  completionTokens: number;
  timestamp: number;
  councilRunId?: string;
}

export interface CouncilDecisionCandidate {
  id: string;
  label: string;
}

export interface CouncilDecisionBriefSnapshot {
  question: string;
  objective?: string;
  constraints?: string;
  successMeasures?: string;
  deadline?: string;
  attachmentsSummary?: string;
  candidates?: CouncilDecisionCandidate[];
}

export interface CouncilSeatSnapshot {
  id: string;
  kind: 'deliberator' | 'chair';
  personaId: string;
  personaName: string;
  personaRole: string;
  personaSystemPrompt: string;
  provider: ModelProvider;
  model: string;
  anonymizedLabel?: string;
}

export interface CouncilPhaseRecord {
  id: string;
  phase: Exclude<CouncilRunPhase, 'setup' | 'complete'>;
  seatId: string;
  speakerPersonaId: string;
  status: CouncilPhaseRecordStatus;
  promptVersion: 1;
  systemPrompt: string;
  userPrompt: string;
  output: string;
  messageId?: string;
  promptTokens?: number;
  completionTokens?: number;
  errorDetails?: string;
  /** Set only for the single schema-only correction of an earlier final stance. */
  repairOfRecordId?: string;
  startedAt?: number;
  completedAt?: number;
}

export interface CouncilRun {
  id: string;
  chatId: string;
  protocolVersion: 1;
  mode: Exclude<CouncilMode, 'open_forum'>;
  status: CouncilRunStatus;
  phase: CouncilRunPhase;
  decisionBrief: CouncilDecisionBriefSnapshot;
  seats: CouncilSeatSnapshot[];
  chair: CouncilSeatSnapshot;
  budget: {
    limit: number;
    planned: number;
    used: number;
  };
  phaseRecords: CouncilPhaseRecord[];
  createdAt: number;
  updatedAt: number;
  completedAt?: number;
  /** Browser-tab lease that prevents duplicate paid calls after a second tab opens the same run. */
  lease?: {
    ownerId: string;
    expiresAt: number;
  };
}
