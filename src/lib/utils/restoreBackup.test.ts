import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/lib/db';
import { executeBackupRestore } from '@/lib/utils/restoreBackup';
import type { BackupManifest } from '@/components/settings/RestorePreviewModal';

describe('Council backup restore', () => {
  beforeEach(async () => {
    await db.open();
    await db.messages.clear();
    await db.usage.clear();
    await db.councilRuns.clear();
    await db.chats.clear();
    await db.attachments.clear();
  });

  it('remaps every Council reference when a conflicting chat is duplicated', async () => {
    await db.chats.add({
      id: 'chat-source',
      title: 'Existing local chat',
      type: 'council',
      createdAt: 1,
      updatedAt: 1,
    });
    await db.chats.add({
      id: 'unrelated-chat',
      title: 'Unrelated local chat',
      type: 'council',
      createdAt: 1,
      updatedAt: 1,
    });
    await db.messages.add({
      id: 'message-source',
      chatId: 'unrelated-chat',
      role: 'assistant',
      content: 'Do not overwrite this record.',
      timestamp: 1,
    });
    const manifest: BackupManifest = {
      version: 'framework-engine.backup/v2',
      createdAt: 1,
      counts: { personas: 0, chats: 1, messages: 1, usage: 1, councilRuns: 1 },
      data: {
        chats: [
          {
            id: 'chat-source',
            title: 'Imported Council',
            type: 'council',
            createdAt: 1,
            updatedAt: 1,
          },
        ],
        messages: [
          {
            id: 'message-source',
            chatId: 'chat-source',
            role: 'assistant',
            content: 'Phase output',
            timestamp: 1,
            councilRunId: 'run-source',
          },
        ],
        usage: [
          {
            id: 'usage-source',
            chatId: 'chat-source',
            model: 'mock-dialectic',
            promptTokens: 1,
            completionTokens: 1,
            timestamp: 1,
            councilRunId: 'run-source',
          },
        ],
        councilRuns: [
          {
            id: 'run-source',
            chatId: 'chat-source',
            protocolVersion: 1,
            mode: 'guided_quick',
            status: 'completed',
            phase: 'complete',
            decisionBrief: { question: 'Test' },
            seats: [],
            chair: {
              id: 'chair',
              kind: 'chair',
              personaId: 'judge',
              personaName: 'Judge',
              personaRole: 'Chair',
              personaSystemPrompt: '',
              provider: 'mock',
              model: 'mock-dialectic',
            },
            budget: { limit: 1, planned: 1, used: 1 },
            phaseRecords: [
              {
                id: 'record-source',
                phase: 'chair',
                seatId: 'chair',
                speakerPersonaId: 'judge',
                status: 'completed',
                promptVersion: 1,
                systemPrompt: '',
                userPrompt: '',
                output: 'Verdict',
                messageId: 'message-source',
              },
            ],
            createdAt: 1,
            updatedAt: 1,
          },
        ],
      },
    };

    await executeBackupRestore(manifest, {
      restorePersonas: false,
      restoreChats: true,
      restoreGroups: false,
      conflictStrategy: 'duplicate',
    });

    const importedChat = (await db.chats.toArray()).find((chat) => chat.id !== 'chat-source');
    const importedRun = (await db.councilRuns.toArray()).find(
      (run) => run.chatId === importedChat?.id,
    );
    const importedMessage = (await db.messages.toArray()).find(
      (message) => message.chatId === importedChat?.id,
    );
    const importedUsage = (await db.usage.toArray()).find(
      (usage) => usage.chatId === importedChat?.id,
    );

    expect(importedChat).toBeDefined();
    expect(importedRun).toBeDefined();
    expect(importedMessage?.councilRunId).toBe(importedRun?.id);
    expect(importedUsage?.councilRunId).toBe(importedRun?.id);
    expect(importedRun?.phaseRecords[0].messageId).toBe(importedMessage?.id);
    await expect(db.messages.get('message-source')).resolves.toMatchObject({
      chatId: 'unrelated-chat',
      content: 'Do not overwrite this record.',
    });
  });
});
