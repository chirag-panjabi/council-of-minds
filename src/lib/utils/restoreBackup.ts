import JSZip from 'jszip';
import { db } from '@/lib/db';
import type { CouncilRun, Persona, ChatSession, ChatMessage, PersonaGroup } from '@/types';
import type { BackupManifest } from '@/components/settings/RestorePreviewModal';

/**
 * Parses a backup file (.zip archive or .json file) and extracts entity data and manifest summary.
 */
export async function parseBackupFile(file: File): Promise<BackupManifest> {
  const isZip = file.name.endsWith('.zip') || file.type.includes('zip');

  if (isZip) {
    const zip = await JSZip.loadAsync(file);

    // Manifest JSON
    const manifestFile = zip.file('manifest.json');
    let manifestObj: any = {};
    if (manifestFile) {
      const manifestStr = await manifestFile.async('string');
      manifestObj = JSON.parse(manifestStr);
    }

    // Entity JSONs
    const readEntityJson = async (filename: string): Promise<any[]> => {
      const f = zip.file(filename);
      if (!f) return [];
      try {
        const str = await f.async('string');
        return JSON.parse(str);
      } catch {
        return [];
      }
    };

    const personas = await readEntityJson('personas.json');
    const chats = await readEntityJson('chats.json');
    const messages = await readEntityJson('messages.json');
    const groups = await readEntityJson('groups.json');
    const usage = await readEntityJson('usage.json');
    const councilRuns = await readEntityJson('council-runs.json');

    return {
      version: manifestObj.version || 'framework-engine.backup/v1',
      createdAt: manifestObj.createdAt || Date.now(),
      counts: {
        personas: personas.length,
        chats: chats.length,
        messages: messages.length,
        groups: groups.length,
        usage: usage.length,
        councilRuns: councilRuns.length,
      },
      data: { personas, chats, messages, groups, usage, councilRuns },
    };
  } else {
    // Raw JSON file fallback
    const text = await file.text();
    const parsed = JSON.parse(text);

    if (parsed.data) {
      return {
        version: parsed.version || 'v1',
        createdAt: parsed.createdAt || Date.now(),
        counts: {
          personas: parsed.data.personas?.length || 0,
          chats: parsed.data.chats?.length || 0,
          messages: parsed.data.messages?.length || 0,
          groups: parsed.data.groups?.length || 0,
          usage: parsed.data.usage?.length || 0,
          councilRuns: parsed.data.councilRuns?.length || 0,
        },
        data: parsed.data,
      };
    } else {
      throw new Error('Invalid backup archive structure.');
    }
  }
}

/**
 * Executes database restore transaction to commit entities to IndexedDB based on user options.
 */
export async function executeBackupRestore(
  manifest: BackupManifest,
  options: {
    restorePersonas: boolean;
    restoreChats: boolean;
    restoreGroups?: boolean;
    conflictStrategy: 'replace' | 'duplicate' | 'skip';
  },
): Promise<{ personasRestored: number; chatsRestored: number; groupsRestored: number }> {
  let personasRestored = 0;
  let chatsRestored = 0;
  let groupsRestored = 0;

  if (!manifest || !manifest.data) return { personasRestored, chatsRestored, groupsRestored };

  const [
    existingPersonas,
    existingChats,
    existingGroups,
    existingMessages,
    existingUsage,
    existingRuns,
  ] = await Promise.all([
    db.personas.toArray(),
    db.chats.toArray(),
    db.groups.toArray(),
    db.messages.toArray(),
    db.usage.toArray(),
    db.councilRuns.toArray(),
  ]);
  const existingPersonaIds = new Set(existingPersonas.map((item) => item.id));
  const existingChatIds = new Set(existingChats.map((item) => item.id));
  const existingGroupIds = new Set(existingGroups.map((item) => item.id));
  const existingMessageIds = new Set(existingMessages.map((item) => item.id));
  const existingUsageIds = new Set(existingUsage.map((item) => item.id));
  const existingRunIds = new Set(existingRuns.map((item) => item.id));
  const existingMessageChatIds = new Map(existingMessages.map((item) => [item.id, item.chatId]));
  const existingUsageChatIds = new Map(existingUsage.map((item) => [item.id, item.chatId]));
  const existingRunChatIds = new Map(existingRuns.map((item) => [item.id, item.chatId]));
  const makeImportedId = (prefix: string) =>
    `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  await db.transaction(
    'rw',
    [db.personas, db.groups, db.chats, db.messages, db.attachments, db.usage, db.councilRuns],
    async () => {
      if (options.restorePersonas) {
        for (const persona of manifest.data.personas || []) {
          const exists = existingPersonaIds.has(persona.id);
          if (exists && options.conflictStrategy === 'skip') continue;
          const restoredPersona =
            exists && options.conflictStrategy === 'duplicate'
              ? {
                  ...persona,
                  id: makeImportedId('custom'),
                  name: `${persona.name} (Imported)`,
                }
              : persona;
          await db.personas.put(restoredPersona);
          existingPersonaIds.add(restoredPersona.id);
          personasRestored++;
        }
      }

      const chatIdMap = new Map<string, string>();
      const messages = manifest.data.messages || [];
      const runs = manifest.data.councilRuns || [];

      if (options.restoreChats) {
        for (const chat of manifest.data.chats || []) {
          const exists = existingChatIds.has(chat.id);
          if (exists && options.conflictStrategy === 'skip') continue;
          const duplicate = exists && options.conflictStrategy === 'duplicate';
          const targetChatId = duplicate ? makeImportedId('chat') : chat.id;
          chatIdMap.set(chat.id, targetChatId);

          if (exists && options.conflictStrategy === 'replace') {
            const currentMessages = await db.messages.where('chatId').equals(chat.id).toArray();
            const currentMessageIds = currentMessages.map((message) => message.id);
            if (currentMessageIds.length) {
              await db.attachments.where('messageId').anyOf(currentMessageIds).delete();
            }
            await db.messages.where('chatId').equals(chat.id).delete();
            await db.usage.where('chatId').equals(chat.id).delete();
            await db.councilRuns.where('chatId').equals(chat.id).delete();
          }

          await db.chats.put({
            ...chat,
            id: targetChatId,
            title: duplicate ? `${chat.title || 'Chat'} (Imported)` : chat.title,
          });
          existingChatIds.add(targetChatId);
          chatsRestored++;
        }

        const runIdMap = new Map<string, string>();
        for (const run of runs) {
          const targetChatId = chatIdMap.get(run.chatId);
          if (!targetChatId) continue;
          const needsNewId =
            targetChatId !== run.chatId ||
            (existingRunIds.has(run.id) && existingRunChatIds.get(run.id) !== targetChatId);
          const targetRunId = needsNewId ? makeImportedId('run') : run.id;
          runIdMap.set(run.id, targetRunId);
          existingRunIds.add(targetRunId);
          existingRunChatIds.set(targetRunId, targetChatId);
        }

        const messageIdMap = new Map<string, string>();
        for (const message of messages) {
          const targetChatId = chatIdMap.get(message.chatId);
          if (!targetChatId) continue;
          const needsNewId =
            targetChatId !== message.chatId ||
            (existingMessageIds.has(message.id) &&
              existingMessageChatIds.get(message.id) !== targetChatId);
          const targetMessageId = needsNewId ? makeImportedId('msg') : message.id;
          messageIdMap.set(message.id, targetMessageId);
          await db.messages.put({
            ...message,
            id: targetMessageId,
            chatId: targetChatId,
            councilRunId: message.councilRunId
              ? runIdMap.get(message.councilRunId) || message.councilRunId
              : undefined,
          });
          existingMessageIds.add(targetMessageId);
          existingMessageChatIds.set(targetMessageId, targetChatId);
        }

        for (const run of runs) {
          const targetChatId = chatIdMap.get(run.chatId);
          const targetRunId = runIdMap.get(run.id);
          if (!targetChatId || !targetRunId) continue;
          const restoredRun: CouncilRun = {
            ...run,
            id: targetRunId,
            chatId: targetChatId,
            lease: undefined,
            phaseRecords: run.phaseRecords.map((record: CouncilRun['phaseRecords'][number]) => ({
              ...record,
              messageId: record.messageId
                ? messageIdMap.get(record.messageId) || record.messageId
                : undefined,
            })),
          };
          await db.councilRuns.put(restoredRun);
        }

        for (const usage of manifest.data.usage || []) {
          const targetChatId = chatIdMap.get(usage.chatId);
          if (!targetChatId) continue;
          const needsNewId =
            targetChatId !== usage.chatId ||
            (existingUsageIds.has(usage.id) && existingUsageChatIds.get(usage.id) !== targetChatId);
          const targetUsageId = needsNewId ? makeImportedId('usage') : usage.id;
          await db.usage.put({
            ...usage,
            id: targetUsageId,
            chatId: targetChatId,
            councilRunId: usage.councilRunId
              ? runIdMap.get(usage.councilRunId) || usage.councilRunId
              : undefined,
          });
          existingUsageIds.add(targetUsageId);
          existingUsageChatIds.set(targetUsageId, targetChatId);
        }
      }

      if (options.restoreGroups) {
        for (const group of manifest.data.groups || []) {
          const exists = existingGroupIds.has(group.id);
          if (exists && options.conflictStrategy === 'skip') continue;
          const restoredGroup =
            exists && options.conflictStrategy === 'duplicate'
              ? {
                  ...group,
                  id: makeImportedId('group'),
                  name: `${group.name} (Imported)`,
                }
              : group;
          await db.groups.put(restoredGroup);
          existingGroupIds.add(restoredGroup.id);
          groupsRestored++;
        }
      }
    },
  );

  return { personasRestored, chatsRestored, groupsRestored };
}
