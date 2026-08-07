import { db } from '@/lib/db';

/** Removes a chat and every record that is meaningful only in that chat. */
export async function deleteChatWithDependents(chatId: string): Promise<void> {
  await db.transaction(
    'rw',
    [db.chats, db.messages, db.attachments, db.usage, db.councilRuns],
    async () => {
      const messages = await db.messages.where('chatId').equals(chatId).toArray();
      const messageIds = messages.map((message) => message.id);

      if (messageIds.length) {
        await db.attachments.where('messageId').anyOf(messageIds).delete();
      }
      await db.messages.where('chatId').equals(chatId).delete();
      await db.usage.where('chatId').equals(chatId).delete();
      await db.councilRuns.where('chatId').equals(chatId).delete();
      await db.chats.delete(chatId);
    },
  );
}

/** Clears every persisted conversation while preserving personas, groups, and local settings. */
export async function clearChatHistory(): Promise<void> {
  await db.transaction(
    'rw',
    [db.chats, db.messages, db.attachments, db.usage, db.councilRuns],
    async () => {
      await db.attachments.clear();
      await db.messages.clear();
      await db.usage.clear();
      await db.councilRuns.clear();
      await db.chats.clear();
    },
  );
}

/** Clears all IndexedDB stores, including Council-specific run state. */
export async function clearAllDatabaseData(): Promise<void> {
  await db.transaction(
    'rw',
    [db.personas, db.groups, db.chats, db.messages, db.attachments, db.usage, db.councilRuns],
    async () => {
      await db.personas.clear();
      await db.groups.clear();
      await db.attachments.clear();
      await db.messages.clear();
      await db.usage.clear();
      await db.councilRuns.clear();
      await db.chats.clear();
    },
  );
}
