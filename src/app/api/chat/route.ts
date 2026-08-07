import { NextRequest, NextResponse } from 'next/server';
import { redactSensitiveData } from '@/lib/utils/redact';
import { truncateMessagesForModel } from '@/lib/utils/contextTruncation';

export const runtime = 'edge';

const FALLBACK_CHAINS: Record<string, string[]> = {
  // OpenAI
  'gpt-4o': ['gpt-4o-mini', 'gpt-3.5-turbo'],
  'o3-mini': ['gpt-4o-mini'],
  o1: ['gpt-4o', 'gpt-4o-mini'],

  // Anthropic
  'claude-3-7-sonnet-20250219': ['claude-3-5-sonnet-20241022', 'claude-3-5-haiku-20241022'],
  'claude-3-5-sonnet-20241022': ['claude-3-5-haiku-20241022'],
  'claude-3-opus-20240229': ['claude-3-5-sonnet-20241022', 'claude-3-5-haiku-20241022'],

  // Gemini
  'gemini-2.5-flash': ['gemini-2.0-flash', 'gemini-1.5-flash', 'gemini-1.5-pro'],
  'gemini-1.5-pro': ['gemini-2.5-flash', 'gemini-2.0-flash'],
};

function getModelCandidates(primaryModel: string, allowFallbacks: boolean): string[] {
  if (!allowFallbacks) return [primaryModel];
  const fallbacks = FALLBACK_CHAINS[primaryModel] || [];
  const candidates = [primaryModel, ...fallbacks];

  // Deduplicate
  return Array.from(new Set(candidates));
}

export async function POST(req: NextRequest) {
  try {
    const provider = req.headers.get('x-provider') || 'openai';
    const apiKey = req.headers.get('x-api-key');
    const body = await req.json();
    const { model: requestedModel = 'default', messages, systemPrompt, temperature = 0.7 } = body;
    const allowFallbacks = body.allowFallbacks !== false;
    const requestedMaxOutputTokens = Number(body.maxOutputTokens);
    const maxOutputTokens = Number.isFinite(requestedMaxOutputTokens)
      ? Math.min(Math.max(Math.floor(requestedMaxOutputTokens), 64), 16384)
      : 4096;

    if (
      !apiKey &&
      provider !== 'ollama' &&
      provider !== 'mock' &&
      requestedModel !== 'mock-dialectic'
    ) {
      return NextResponse.json(
        { error: 'Missing API Key for provider: ' + provider },
        { status: 401 },
      );
    }

    const encoder = new TextEncoder();
    const decoder = new TextDecoder();

    // Mock / Dry-Run Provider Handler (Gap 11.2)
    if (
      provider === 'mock' ||
      requestedModel === 'mock-dialectic' ||
      requestedModel?.startsWith('mock/')
    ) {
      const mockPrompt = String(messages?.[messages.length - 1]?.content || '');
      const candidateIds = Array.from(
        mockPrompt.matchAll(/^\s*-\s*([a-z0-9_-]+):/gim),
        (match) => match[1],
      );
      const mockCandidate = candidateIds[0] || 'abstain';
      const mockStance = `STANCE: ${mockCandidate}\nCONFIDENCE: medium\nDEALBREAKER: no`;
      const responseText = /one-time schema repair/i.test(mockPrompt)
        ? mockStance
        : /Phase 1: independent analysis/i.test(mockPrompt)
          ? 'Restatement: A mock independent analysis.\nAlternative framing: Test the smallest reversible action.\nFacts and assumptions: This is a deterministic dry run.\nAnalysis: Compare risk and reversibility.\nRecommendation: Run a bounded pilot.\nWhat would change my mind: Evidence of unacceptable downside.\nConfidence: medium.'
          : /Phase 2: anonymous cross-examination/i.test(mockPrompt)
            ? `Challenge: Member A needs a measurable downside test.\nStrengthen or concede: Member B correctly prioritizes reversibility.\nNew contribution: Define a stop condition.\nPosition update: Unchanged.\nEvidence type: heuristic.${/STANCE:/i.test(mockPrompt) ? `\n${mockStance}` : ''}`
            : /Phase 3: final position/i.test(mockPrompt)
              ? `Choose the reversible option.\n${mockStance}`
              : /Decision status:/i.test(mockPrompt)
                ? 'Decision status: supported.\nUnresolved questions: Validate the pilot metric.\nAgreements and live disagreements: Reversibility is preferred; scale remains uncertain.\nTrade-offs and acceptable compromises: Trade speed for bounded exposure.\nRecommendation or decision options: Run the pilot.\nKill criteria: If the metric misses target by the deadline, reconsider the pilot.\nOne concrete next step with an owner and artifact: Owner: operator. Artifact: pilot brief.\nReliability notes: Mock seats completed deterministically.'
                : `[Mock Dialectic Stream] Synthetic response generated for offline dry-run testing. Persona active for model target '${requestedModel}'.`;
      const mockStream = new ReadableStream({
        async start(controller) {
          const words = responseText.split(' ');
          for (const word of words) {
            controller.enqueue(encoder.encode(`data: ${JSON.stringify({ text: word + ' ' })}\n\n`));
            await new Promise((r) => setTimeout(r, 40));
          }
          controller.enqueue(encoder.encode('data: [DONE]\n\n'));
          controller.close();
        },
      });

      return new NextResponse(mockStream, {
        headers: {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
          Connection: 'keep-alive',
          'X-Response-Model': 'mock-dialectic',
        },
      });
    }

    // Truncate messages to fit target model context window limit
    const truncatedMessages = truncateMessagesForModel(
      messages,
      requestedModel,
      systemPrompt,
      maxOutputTokens,
    );

    const fullMessages = systemPrompt
      ? [{ role: 'system', content: systemPrompt }, ...truncatedMessages]
      : truncatedMessages;

    const RETRIABLE_STATUSES = [404, 429, 500, 502, 503, 504];

    // OpenRouter Provider
    if (provider === 'openrouter' || requestedModel.startsWith('openrouter/')) {
      const targetModel = requestedModel === 'openrouter/auto' ? 'openrouter/auto' : requestedModel;
      const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
          'HTTP-Referer': 'http://localhost:3000',
          'X-Title': 'Council of Minds',
        },
        body: JSON.stringify({
          model: targetModel,
          messages: fullMessages,
          stream: true,
          temperature,
          max_tokens: maxOutputTokens,
          stream_options: { include_usage: true },
        }),
      });

      if (!response.ok) {
        const errorText = await response.text();
        return NextResponse.json(
          { error: redactSensitiveData(errorText) },
          { status: response.status },
        );
      }

      // Stream Success with normalized SSE transformation
      let buffer = '';

      const transformStream = new TransformStream({
        transform(chunk, controller) {
          buffer += decoder.decode(chunk, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() || '';

          for (const line of lines) {
            const trimmed = line.trim();
            if (trimmed.startsWith('data: ')) {
              const dataStr = trimmed.slice(6);
              if (dataStr === '[DONE]') {
                controller.enqueue(encoder.encode('data: [DONE]\n\n'));
                continue;
              }
              try {
                const parsed = JSON.parse(dataStr);
                const text = parsed.choices?.[0]?.delta?.content || parsed.choices?.[0]?.text;
                if (text) {
                  controller.enqueue(encoder.encode(`data: ${JSON.stringify({ text })}\n\n`));
                }
                if (parsed.usage) {
                  controller.enqueue(
                    encoder.encode(
                      `data: ${JSON.stringify({
                        usage: {
                          promptTokens: parsed.usage.prompt_tokens || 0,
                          completionTokens: parsed.usage.completion_tokens || 0,
                        },
                      })}\n\n`,
                    ),
                  );
                }
              } catch {}
            }
          }
        },
        flush(controller) {
          controller.enqueue(encoder.encode('data: [DONE]\n\n'));
        },
      });

      return new NextResponse(response.body!.pipeThrough(transformStream), {
        headers: {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
          Connection: 'keep-alive',
          'X-Response-Model': targetModel,
        },
      });
    }

    // 1. OpenAI Provider
    if (provider === 'openai') {
      const candidates = getModelCandidates(requestedModel || 'gpt-4o', allowFallbacks);
      let lastErrorText = '';
      let lastStatus = 500;

      for (let i = 0; i < candidates.length; i++) {
        const currentModel = candidates[i];
        const isFallback = currentModel !== requestedModel;

        const response = await fetch('https://api.openai.com/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            model: currentModel,
            messages: fullMessages,
            stream: true,
            temperature,
            max_tokens: maxOutputTokens,
            stream_options: { include_usage: true },
          }),
        });

        if (!response.ok) {
          lastErrorText = await response.text();
          lastStatus = response.status;
          if (RETRIABLE_STATUSES.includes(response.status) && i < candidates.length - 1) {
            continue; // Failover to next candidate in chain
          }
          return new NextResponse(redactSensitiveData(lastErrorText), { status: lastStatus });
        }

        // Stream Success
        let buffer = '';
        let hasSentFallbackMeta = false;

        const transformStream = new TransformStream({
          start(controller) {
            if (isFallback && !hasSentFallbackMeta) {
              hasSentFallbackMeta = true;
              controller.enqueue(
                encoder.encode(
                  `data: ${JSON.stringify({ meta: { fallbackModel: currentModel, originalModel: requestedModel } })}\n\n`,
                ),
              );
            }
          },
          transform(chunk, controller) {
            buffer += decoder.decode(chunk, { stream: true });
            const lines = buffer.split('\n');
            buffer = lines.pop() || '';

            for (const line of lines) {
              const trimmed = line.trim();
              if (trimmed.startsWith('data: ')) {
                const dataStr = trimmed.slice(6);
                if (dataStr === '[DONE]') {
                  controller.enqueue(encoder.encode('data: [DONE]\n\n'));
                  continue;
                }
                try {
                  const parsed = JSON.parse(dataStr);
                  const text = parsed.choices?.[0]?.delta?.content;
                  if (text) {
                    controller.enqueue(encoder.encode(`data: ${JSON.stringify({ text })}\n\n`));
                  }
                  if (parsed.usage) {
                    controller.enqueue(
                      encoder.encode(
                        `data: ${JSON.stringify({
                          usage: {
                            promptTokens: parsed.usage.prompt_tokens || 0,
                            completionTokens: parsed.usage.completion_tokens || 0,
                          },
                        })}\n\n`,
                      ),
                    );
                  }
                } catch {}
              }
            }
          },
          flush(controller) {
            controller.enqueue(encoder.encode('data: [DONE]\n\n'));
          },
        });

        return new NextResponse(response.body!.pipeThrough(transformStream), {
          headers: {
            'Content-Type': 'text/event-stream',
            'Cache-Control': 'no-cache',
            Connection: 'keep-alive',
          },
        });
      }
    }

    // 2. Anthropic Provider
    if (provider === 'anthropic') {
      const candidates = getModelCandidates(
        requestedModel || 'claude-3-5-sonnet-20241022',
        allowFallbacks,
      );
      const anthropicMessages = messages.map((m: any) => ({
        role: m.role === 'assistant' ? 'assistant' : 'user',
        content: m.content,
      }));

      let lastErrorText = '';
      let lastStatus = 500;

      for (let i = 0; i < candidates.length; i++) {
        const currentModel = candidates[i];
        const isFallback = currentModel !== requestedModel;

        const response = await fetch('https://api.anthropic.com/v1/messages', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': apiKey!,
            'anthropic-version': '2023-06-01',
          },
          body: JSON.stringify({
            model: currentModel,
            system: systemPrompt || undefined,
            messages: anthropicMessages,
            max_tokens: maxOutputTokens,
            stream: true,
          }),
        });

        if (!response.ok) {
          lastErrorText = await response.text();
          lastStatus = response.status;
          if (RETRIABLE_STATUSES.includes(response.status) && i < candidates.length - 1) {
            continue;
          }
          return new NextResponse(redactSensitiveData(lastErrorText), { status: lastStatus });
        }

        let buffer = '';
        let hasSentFallbackMeta = false;

        const transformStream = new TransformStream({
          start(controller) {
            if (isFallback && !hasSentFallbackMeta) {
              hasSentFallbackMeta = true;
              controller.enqueue(
                encoder.encode(
                  `data: ${JSON.stringify({ meta: { fallbackModel: currentModel, originalModel: requestedModel } })}\n\n`,
                ),
              );
            }
          },
          transform(chunk, controller) {
            buffer += decoder.decode(chunk, { stream: true });
            const lines = buffer.split('\n');
            buffer = lines.pop() || '';

            for (const line of lines) {
              const trimmed = line.trim();
              if (trimmed.startsWith('data: ')) {
                const dataStr = trimmed.slice(6);
                try {
                  const parsed = JSON.parse(dataStr);
                  if (parsed.type === 'content_block_delta' && parsed.delta?.text) {
                    controller.enqueue(
                      encoder.encode(`data: ${JSON.stringify({ text: parsed.delta.text })}\n\n`),
                    );
                  }
                  if (parsed.type === 'message_delta' && parsed.usage) {
                    controller.enqueue(
                      encoder.encode(
                        `data: ${JSON.stringify({
                          usage: {
                            promptTokens: 0,
                            completionTokens: parsed.usage.output_tokens || 0,
                          },
                        })}\n\n`,
                      ),
                    );
                  }
                } catch {}
              }
            }
          },
          flush(controller) {
            controller.enqueue(encoder.encode('data: [DONE]\n\n'));
          },
        });

        return new NextResponse(response.body!.pipeThrough(transformStream), {
          headers: {
            'Content-Type': 'text/event-stream',
            'Cache-Control': 'no-cache',
            Connection: 'keep-alive',
          },
        });
      }
    }

    // 3. Gemini Provider
    if (provider === 'gemini') {
      const candidates = getModelCandidates(requestedModel || 'gemini-2.5-flash', allowFallbacks);
      const contents = messages.map((m: any) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }],
      }));

      let lastErrorText = '';
      let lastStatus = 500;

      for (let i = 0; i < candidates.length; i++) {
        const currentModel = candidates[i];
        const isFallback = currentModel !== requestedModel;
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${currentModel}:streamGenerateContent?alt=sse&key=${apiKey}`;

        const response = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: systemPrompt ? { parts: [{ text: systemPrompt }] } : undefined,
            contents,
            generationConfig: { maxOutputTokens },
          }),
        });

        if (!response.ok) {
          lastErrorText = await response.text();
          lastStatus = response.status;
          if (RETRIABLE_STATUSES.includes(response.status) && i < candidates.length - 1) {
            continue;
          }
          return new NextResponse(redactSensitiveData(lastErrorText), { status: lastStatus });
        }

        let buffer = '';
        let hasSentFallbackMeta = false;

        const transformStream = new TransformStream({
          start(controller) {
            if (isFallback && !hasSentFallbackMeta) {
              hasSentFallbackMeta = true;
              controller.enqueue(
                encoder.encode(
                  `data: ${JSON.stringify({ meta: { fallbackModel: currentModel, originalModel: requestedModel } })}\n\n`,
                ),
              );
            }
          },
          transform(chunk, controller) {
            buffer += decoder.decode(chunk, { stream: true });
            const lines = buffer.split('\n');
            buffer = lines.pop() || '';

            for (const line of lines) {
              const trimmed = line.trim();
              if (trimmed.startsWith('data: ')) {
                const dataStr = trimmed.slice(6);
                if (dataStr === '[DONE]') {
                  controller.enqueue(encoder.encode('data: [DONE]\n\n'));
                  continue;
                }
                try {
                  const parsed = JSON.parse(dataStr);
                  const text = parsed.candidates?.[0]?.content?.parts?.[0]?.text;
                  if (text) {
                    controller.enqueue(encoder.encode(`data: ${JSON.stringify({ text })}\n\n`));
                  }
                  if (parsed.usageMetadata) {
                    controller.enqueue(
                      encoder.encode(
                        `data: ${JSON.stringify({
                          usage: {
                            promptTokens: parsed.usageMetadata.promptTokenCount || 0,
                            completionTokens: parsed.usageMetadata.candidatesTokenCount || 0,
                          },
                        })}\n\n`,
                      ),
                    );
                  }
                } catch {}
              }
            }
          },
          flush(controller) {
            controller.enqueue(encoder.encode('data: [DONE]\n\n'));
          },
        });

        return new NextResponse(response.body!.pipeThrough(transformStream), {
          headers: {
            'Content-Type': 'text/event-stream',
            'Cache-Control': 'no-cache',
            Connection: 'keep-alive',
          },
        });
      }
    }

    // 4. Ollama Local Provider
    if (provider === 'ollama') {
      const ollamaUrl = req.headers.get('x-ollama-url') || 'http://localhost:11434';
      const candidates = getModelCandidates(requestedModel || 'llama3', allowFallbacks);
      let lastErrorText = '';
      let lastStatus = 500;

      for (let i = 0; i < candidates.length; i++) {
        const currentModel = candidates[i];
        const isFallback = currentModel !== requestedModel;

        const response = await fetch(`${ollamaUrl}/api/generate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: currentModel,
            prompt: messages[messages.length - 1]?.content || '',
            system: systemPrompt,
            stream: true,
            options: { num_predict: maxOutputTokens },
          }),
        });

        if (!response.ok) {
          lastErrorText = await response.text();
          lastStatus = response.status;
          if (RETRIABLE_STATUSES.includes(response.status) && i < candidates.length - 1) {
            continue;
          }
          return new NextResponse(redactSensitiveData(lastErrorText), { status: lastStatus });
        }

        let buffer = '';
        let hasSentFallbackMeta = false;

        const transformStream = new TransformStream({
          start(controller) {
            if (isFallback && !hasSentFallbackMeta) {
              hasSentFallbackMeta = true;
              controller.enqueue(
                encoder.encode(
                  `data: ${JSON.stringify({ meta: { fallbackModel: currentModel, originalModel: requestedModel } })}\n\n`,
                ),
              );
            }
          },
          transform(chunk, controller) {
            buffer += decoder.decode(chunk, { stream: true });
            const lines = buffer.split('\n');
            buffer = lines.pop() || '';

            for (const line of lines) {
              const trimmed = line.trim();
              if (!trimmed) continue;
              try {
                const parsed = JSON.parse(trimmed);
                const text = parsed.response;
                if (text) {
                  controller.enqueue(encoder.encode(`data: ${JSON.stringify({ text })}\n\n`));
                }
                if (parsed.prompt_eval_count || parsed.eval_count) {
                  controller.enqueue(
                    encoder.encode(
                      `data: ${JSON.stringify({
                        usage: {
                          promptTokens: parsed.prompt_eval_count || 0,
                          completionTokens: parsed.eval_count || 0,
                        },
                      })}\n\n`,
                    ),
                  );
                }
              } catch {}
            }
          },
          flush(controller) {
            controller.enqueue(encoder.encode('data: [DONE]\n\n'));
          },
        });

        return new NextResponse(response.body!.pipeThrough(transformStream), {
          headers: {
            'Content-Type': 'text/event-stream',
            'Cache-Control': 'no-cache',
            Connection: 'keep-alive',
          },
        });
      }
    }

    return NextResponse.json(
      { error: 'Unsupported provider: ' + redactSensitiveData(provider) },
      { status: 400 },
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: redactSensitiveData(err.message) || 'Internal proxy error' },
      { status: 500 },
    );
  }
}
