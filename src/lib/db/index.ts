import Dexie, { type Table } from 'dexie';
import type {
  CouncilRun,
  Persona,
  PersonaGroup,
  ChatSession,
  ChatMessage,
  MessageAttachment,
  UsageRecord,
} from '@/types';
import generatedPersonasRaw from '@/lib/db/fixtures/generated-personas.json';
import { DEFAULT_PERSONA_GROUPS } from '@/lib/db/defaultGroups';

export const DEFAULT_SYNTHESIZER_ID = 'official-council-neural-judge';
const OFFICIAL_RUNTIME_CONTRACT_MARKER = '## Application Runtime Contract';

export function isOfficialPersona(p?: Partial<Persona> | null): boolean {
  if (!p) return false;
  if (p.isSystem === true) return true;
  if (p.isCustom === true) return false;
  if (p.id?.startsWith('official-')) return true;
  if (p.id?.startsWith('custom-')) return false;
  return false;
}

export function formatPersonaOptionLabel(
  p: Partial<Persona> | null | undefined,
  prefix = '',
): string {
  if (!p || !p.name) return '';
  const cleanName = p.name.replace(/\s*\([^)]*\)/g, '').trim();
  const role = p.role ? ` (${p.role})` : '';
  return `${prefix}${cleanName}${role}`;
}

function appendOfficialRuntimeContract(currentPrompt: string, canonicalPrompt: string): string {
  if (currentPrompt.includes(OFFICIAL_RUNTIME_CONTRACT_MARKER)) return currentPrompt;
  const contractStart = canonicalPrompt.indexOf(OFFICIAL_RUNTIME_CONTRACT_MARKER);
  if (contractStart === -1) return currentPrompt;
  return `${currentPrompt.trim()}\n\n${canonicalPrompt.slice(contractStart).trim()}`;
}

function formatGeneratedPersona(p: any): Persona {
  const rawName = p.name || 'AI Persona';
  let cleanName = rawName;
  let roleStr = 'AI Thought Partner';

  if (rawName.includes('(')) {
    cleanName = rawName.split('(')[0].trim();
    roleStr = rawName.split('(')[1].replace(')', '').trim();
  } else if (rawName.includes('Framework')) {
    roleStr = 'Philosophical Framework';
  } else if (rawName.includes('CTO')) {
    roleStr = 'Technology Strategy';
  } else if (rawName.includes('VC') || rawName.includes('Partner')) {
    roleStr = 'Venture Capital';
  }

  const isNeuralJudge = p.agent_id === 'council-neural-judge' || p.name?.includes('Neural Judge');
  const personaId = isNeuralJudge
    ? DEFAULT_SYNTHESIZER_ID
    : p.id.startsWith('official-')
      ? p.id
      : `official-${p.id}`;

  return {
    id: personaId,
    name: cleanName,
    role: roleStr,
    description: p.description || 'Analytical thought partner and reasoning framework.',
    systemPrompt: p.instructions || p.systemPrompt || '',
    tags: p.tags || ['AI', 'Philosophy', 'Strategy'],
    isArchived: Boolean(p.isArchived),
    isSystem: true,
    isCustom: false,
    isFavorite: Boolean(p.isFavorite),
    welcomeMessage: p.welcome_message || p.welcomeMessage,
    uiColor: p.ui_color || p.uiColor || 'indigo',
    createdAt: p.createdAt || Date.now(),
    updatedAt: p.updatedAt || Date.now(),
  };
}

function buildDefaultGroups(personas: Persona[]): PersonaGroup[] {
  const personasByName = new Map(personas.map((persona) => [persona.name, persona]));
  const neuralJudgeId = personasByName.get('Neural Judge')?.id || DEFAULT_SYNTHESIZER_ID;
  const createdAt = Date.now();

  return DEFAULT_PERSONA_GROUPS.flatMap((definition) => {
    const personaIds = definition.personaNames
      .map((name) => personasByName.get(name)?.id)
      .filter((id): id is string => Boolean(id));
    if (personaIds.length !== definition.personaNames.length) return [];
    return [
      {
        id: definition.id,
        name: definition.name,
        description: definition.description,
        personaIds,
        synthesizerPersonaId: neuralJudgeId,
        createdAt,
      },
    ];
  });
}

export class CouncilDatabase extends Dexie {
  personas!: Table<Persona, string>;
  groups!: Table<PersonaGroup, string>;
  chats!: Table<ChatSession, string>;
  messages!: Table<ChatMessage, string>;
  attachments!: Table<MessageAttachment, string>;
  usage!: Table<UsageRecord, string>;
  councilRuns!: Table<CouncilRun, string>;

  constructor() {
    super('CouncilOfMindsDB');

    this.version(1).stores({
      personas: 'id, name, isArchived, createdAt, *tags',
      groups: 'id, name, createdAt',
      chats: 'id, title, type, groupId, personaId, updatedAt',
      messages: 'id, chatId, personaId, role, timestamp',
      attachments: 'id, messageId, createdAt',
      usage: 'id, chatId, personaId, model, timestamp',
    });

    this.version(2)
      .stores({
        personas: 'id, name, isArchived, isSystem, isCustom, isFavorite, createdAt, *tags',
      })
      .upgrade(async (tx) => {
        const existingPersonas = await tx.table('personas').toArray();
        const existingNames = new Set(
          existingPersonas.map((p: Persona) => p.name.trim().toLowerCase()),
        );

        const newOfficialPersonas = (generatedPersonasRaw as any[])
          .map(formatGeneratedPersona)
          .filter((p) => !existingNames.has(p.name.trim().toLowerCase()));

        if (newOfficialPersonas.length > 0) {
          await tx.table('personas').bulkAdd(newOfficialPersonas);
        }
      });

    this.version(3)
      .stores({
        personas: 'id, name, isArchived, isSystem, isCustom, isFavorite, createdAt, *tags',
        groups: 'id, name, createdAt',
        chats: 'id, title, type, groupId, personaId, councilMode, updatedAt',
        messages: 'id, chatId, personaId, councilRunId, councilPhase, role, timestamp',
        attachments: 'id, messageId, createdAt',
        usage: 'id, chatId, personaId, councilRunId, model, timestamp',
        councilRuns: 'id, chatId, status, mode, phase, updatedAt',
      })
      .upgrade(async (tx) => {
        const chats = await tx.table('chats').toArray();
        await Promise.all(
          chats
            .filter((chat: ChatSession) => chat.type === 'council' && !chat.councilMode)
            .map((chat: ChatSession) =>
              tx.table('chats').update(chat.id, { councilMode: 'open_forum' }),
            ),
        );
      });
  }
}

export const db = new CouncilDatabase();

// Seed initial default personas on database creation
db.on('populate', (tx) => {
  const initialPersonas = (generatedPersonasRaw as any[]).map(formatGeneratedPersona);

  tx.table('personas').bulkAdd(initialPersonas);
  tx.table('groups').bulkAdd(buildDefaultGroups(initialPersonas));
});

/** Adds missing curated default groups without altering the user's existing groups. */
export async function ensureDefaultPersonaGroups(): Promise<void> {
  if (typeof window === 'undefined') return;
  const personas = await db.personas.toArray();
  const defaults = buildDefaultGroups(personas);
  await db.transaction('rw', db.groups, async () => {
    // Replaces the old arbitrary first-three-personas seed; user-created groups are untouched.
    await db.groups.delete('founders-council');
    const existingIds = new Set((await db.groups.toArray()).map((group) => group.id));
    const missing = defaults.filter((group) => !existingIds.has(group.id));
    if (missing.length) await db.groups.bulkAdd(missing);
  });
}

export async function ensureOfficialPersonasSynced(): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    const allPersonas = await db.personas.toArray();
    const canonicalPromptsById = new Map(
      (generatedPersonasRaw as any[])
        .map(formatGeneratedPersona)
        .map((persona) => [persona.id, persona.systemPrompt]),
    );
    const seenOfficialNames = new Set<string>();
    const idsToDelete: string[] = [];

    for (const p of allPersonas) {
      // Strip legacy recommendedModel property from DB records
      if ('recommendedModel' in (p as any)) {
        delete (p as any).recommendedModel;
        await db.personas.put(p);
      }

      // Strip redundant parenthesized role suffixes stored in legacy p.name
      if (p.name && p.name.includes('(')) {
        const cleanName = p.name.split('(')[0].trim();
        await db.personas.update(p.id, { name: cleanName });
        p.name = cleanName;
      }

      if (p.isSystem || (!p.isCustom && !p.id.startsWith('custom-'))) {
        const canonicalPrompt = canonicalPromptsById.get(p.id);
        if (canonicalPrompt) {
          const upgradedPrompt = appendOfficialRuntimeContract(
            p.systemPrompt || '',
            canonicalPrompt,
          );
          if (upgradedPrompt !== p.systemPrompt) {
            await db.personas.update(p.id, { systemPrompt: upgradedPrompt, updatedAt: Date.now() });
            p.systemPrompt = upgradedPrompt;
          }
        }
        const normName = p.name.trim().toLowerCase();
        if (seenOfficialNames.has(normName)) {
          idsToDelete.push(p.id);
        } else {
          seenOfficialNames.add(normName);
          if (!p.isSystem) {
            await db.personas.update(p.id, { isSystem: true, isCustom: false });
          }
        }
      }
    }

    if (idsToDelete.length > 0) {
      await db.personas.bulkDelete(idsToDelete);
      console.log(`[CouncilDB] Deduplicated ${idsToDelete.length} duplicate persona entries.`);
    }

    // Check if any official personas from fixtures are missing in local IndexedDB
    const currentPersonas = await db.personas.toArray();
    const currentNames = new Set(currentPersonas.map((p) => p.name.trim().toLowerCase()));
    const missingOfficial = (generatedPersonasRaw as any[])
      .map(formatGeneratedPersona)
      .filter((p) => !currentNames.has(p.name.trim().toLowerCase()));

    if (missingOfficial.length > 0) {
      await db.personas.bulkAdd(missingOfficial);
      console.log(
        `[CouncilDB] Seeded ${missingOfficial.length} missing official personas into IndexedDB.`,
      );
    }
  } catch (e) {
    console.warn('[CouncilDB] Synchronization check skipped:', e);
  }
}

// Trigger automatic sync immediately on module load in browser
if (typeof window !== 'undefined') {
  ensureOfficialPersonasSynced();
}
