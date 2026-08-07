import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/lib/db';
import { clearChatHistory, deleteChatWithDependents } from '@/lib/db/chatLifecycle';

describe('chat lifecycle cleanup', () => {
  beforeEach(async () => {
    await db.open();
    await db.attachments.clear();
    await db.messages.clear();
    await db.usage.clear();
    await db.councilRuns.clear();
    await db.chats.clear();
  });

  it('deletes a chat together with its messages, attachments, usage, and Council run', async () => {
    await db.chats.bulkAdd([
      { id: 'remove', title: 'Remove', type: 'council', createdAt: 1, updatedAt: 1 },
      { id: 'keep', title: 'Keep', type: 'council', createdAt: 1, updatedAt: 1 },
    ]);
    await db.messages.bulkAdd([
      { id: 'remove-message', chatId: 'remove', role: 'assistant', content: 'x', timestamp: 1 },
      { id: 'keep-message', chatId: 'keep', role: 'assistant', content: 'x', timestamp: 1 },
    ]);
    await db.attachments.bulkAdd([
      {
        id: 'remove-attachment',
        messageId: 'remove-message',
        name: 'x.txt',
        type: 'text/plain',
        size: 1,
        data: 'x',
        createdAt: 1,
      },
      {
        id: 'keep-attachment',
        messageId: 'keep-message',
        name: 'y.txt',
        type: 'text/plain',
        size: 1,
        data: 'y',
        createdAt: 1,
      },
    ]);
    await db.usage.bulkAdd([
      {
        id: 'remove-usage',
        chatId: 'remove',
        model: 'mock-dialectic',
        promptTokens: 1,
        completionTokens: 1,
        timestamp: 1,
      },
      {
        id: 'keep-usage',
        chatId: 'keep',
        model: 'mock-dialectic',
        promptTokens: 1,
        completionTokens: 1,
        timestamp: 1,
      },
    ]);
    await db.councilRuns.bulkAdd([
      {
        id: 'remove-run',
        chatId: 'remove',
        protocolVersion: 1,
        mode: 'guided_quick',
        status: 'completed',
        phase: 'complete',
        decisionBrief: { question: 'Remove' },
        seats: [],
        chair: {
          id: 'chair',
          kind: 'chair',
          personaId: 'chair',
          personaName: 'Chair',
          personaRole: 'Chair',
          personaSystemPrompt: '',
          provider: 'mock',
          model: 'mock-dialectic',
        },
        budget: { limit: 1, planned: 1, used: 1 },
        phaseRecords: [],
        createdAt: 1,
        updatedAt: 1,
      },
    ]);

    await deleteChatWithDependents('remove');

    await expect(db.chats.get('remove')).resolves.toBeUndefined();
    await expect(db.messages.get('remove-message')).resolves.toBeUndefined();
    await expect(db.attachments.get('remove-attachment')).resolves.toBeUndefined();
    await expect(db.usage.get('remove-usage')).resolves.toBeUndefined();
    await expect(db.councilRuns.get('remove-run')).resolves.toBeUndefined();
    await expect(db.chats.get('keep')).resolves.toBeDefined();
    await expect(db.attachments.get('keep-attachment')).resolves.toBeDefined();
  });

  it('clears all durable chat data but preserves personas', async () => {
    await db.personas.add({
      id: 'persona',
      name: 'Persona',
      role: 'Role',
      description: 'Description',
      systemPrompt: '',
      tags: [],
      isArchived: false,
      createdAt: 1,
    });
    await db.chats.add({ id: 'chat', title: 'Chat', type: 'council', createdAt: 1, updatedAt: 1 });
    await db.messages.add({
      id: 'message',
      chatId: 'chat',
      role: 'user',
      content: 'x',
      timestamp: 1,
    });

    await clearChatHistory();

    await expect(db.personas.get('persona')).resolves.toBeDefined();
    await expect(db.chats.count()).resolves.toBe(0);
    await expect(db.messages.count()).resolves.toBe(0);
  });
});
