import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { db } from '@/lib/db';
import { GuidedCouncilWorkspace } from '@/components/council/GuidedCouncilWorkspace';
import type { ChatSession, CouncilRun, Persona } from '@/types';

vi.mock('@/components/ui/DynamicModelSelector', () => ({
  DynamicModelSelector: () => <div data-testid="model-selector" />,
}));

const personas: Persona[] = [
  {
    id: 'analyst',
    name: 'Analyst',
    role: 'Analysis',
    description: 'Analyst',
    systemPrompt: '',
    tags: [],
    isArchived: false,
    createdAt: 1,
  },
  {
    id: 'official-council-neural-judge',
    name: 'Neural Judge',
    role: 'Chair',
    description: 'Chair',
    systemPrompt: '',
    tags: [],
    isArchived: false,
    isSystem: true,
    createdAt: 1,
  },
];

const chat: ChatSession = {
  id: 'guided-workspace-test',
  title: 'Council',
  type: 'council',
  personaIds: ['analyst'],
  synthesizerId: 'official-council-neural-judge',
  councilMode: 'guided_quick',
  createdAt: 1,
  updatedAt: 1,
};

const completedRun: CouncilRun = {
  id: 'completed-run',
  chatId: chat.id,
  protocolVersion: 1,
  mode: 'guided_quick',
  status: 'completed',
  phase: 'complete',
  decisionBrief: { question: 'Original decision' },
  seats: [],
  chair: {
    id: 'chair',
    kind: 'chair',
    personaId: 'official-council-neural-judge',
    personaName: 'Neural Judge',
    personaRole: 'Chair',
    personaSystemPrompt: '',
    provider: 'mock',
    model: 'mock-dialectic',
  },
  budget: { limit: 1, planned: 1, used: 1 },
  phaseRecords: [],
  createdAt: 1,
  updatedAt: 1,
  completedAt: 1,
};

describe('GuidedCouncilWorkspace', () => {
  beforeEach(async () => {
    await db.open();
    await db.councilRuns.clear();
    localStorage.clear();
  });

  it('starts a visibly clean decision draft after a completed run', async () => {
    await db.councilRuns.add(completedRun);
    render(
      <GuidedCouncilWorkspace
        chatId={chat.id}
        chatSession={chat}
        personas={personas}
        initialQuestion="URL-provided topic"
      />,
    );

    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Prepare another decision' })).toBeVisible(),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Prepare another decision' }));

    const question = screen.getByLabelText('Decision or question for the Council');
    expect(question).toHaveValue('');
    await waitFor(() => expect(question).toHaveFocus());
    expect(screen.queryByText(/Council verdict complete/)).not.toBeInTheDocument();
  });
});
