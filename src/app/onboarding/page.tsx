'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/lib/db';
import { sanitizeStoredKeys } from '@/lib/utils/formatters';
import {
  ShieldCheck,
  ArrowRight,
  ExternalLink,
  Eye,
  EyeOff,
  User,
  UserCheck,
  CheckCircle2,
  Lock,
  Cpu,
  Server,
  ChevronLeft,
  Zap,
} from 'lucide-react';

/* Hallmark · genre: editorial · macrostructure: 12-letter · theme: newsprint · nav: N9 · footer: Ft6 */

export default function OnboardingPage() {
  const router = useRouter();
  const personas = useLiveQuery(() => db.personas.toArray()) || [];

  const [currentStep, setCurrentStep] = useState<1 | 2 | 3>(1);

  // Step 2 & 3 State
  const [selectedProvider, setSelectedProvider] = useState<
    'openai' | 'anthropic' | 'gemini' | 'openrouter' | 'ollama'
  >('openai');
  const [apiKey, setApiKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [ollamaUrl, setOllamaUrl] = useState('http://localhost:11434');
  const [selectedPersonaId, setSelectedPersonaId] = useState<string>(
    '2cfc4b5b-ba28-5fc5-97f3-79186fc174d1',
  );
  const [systemProfile, setSystemProfile] = useState('');
  const [isValidating, setIsValidating] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    sanitizeStoredKeys();
    if (typeof window !== 'undefined' && selectedProvider !== 'ollama') {
      setApiKey(localStorage.getItem(`framework-engine:api-key:${selectedProvider}`) || '');
    }
  }, []);

  const [quickTestState, setQuickTestState] = useState<{
    status: 'idle' | 'testing' | 'success' | 'error';
    latencyMs?: number;
    message?: string;
  }>({ status: 'idle' });

  const handleQuickTestConnection = async () => {
    setQuickTestState({ status: 'testing' });
    const startTime = Date.now();

    try {
      if (selectedProvider === 'ollama') {
        const res = await fetch(`${ollamaUrl}/api/tags`).catch(() => null);
        const latencyMs = Date.now() - startTime;
        if (!res || !res.ok) {
          throw new Error('Local server unreachable or CORS blocked.');
        }
        setQuickTestState({
          status: 'success',
          latencyMs,
          message: `Verified local connection in ${latencyMs}ms`,
        });
      } else {
        if (!apiKey.trim()) {
          throw new Error('Please enter an API key to test.');
        }
        const res = await fetch('/api/validate-key', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-provider': selectedProvider,
            'x-api-key': apiKey.trim(),
            'x-ollama-url': ollamaUrl,
          },
        });
        const latencyMs = Date.now() - startTime;
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.success) {
          const rawErr = data.error || `Key validation failed (${res.status})`;
          const errMsg =
            typeof rawErr === 'object' ? rawErr.message || JSON.stringify(rawErr) : String(rawErr);
          throw new Error(errMsg);
        }
        setQuickTestState({
          status: 'success',
          latencyMs,
          message: `Verified (${data.modelCount || 1} models, ${latencyMs}ms echo)`,
        });
      }
    } catch (err: any) {
      setQuickTestState({
        status: 'error',
        message:
          typeof err?.message === 'object'
            ? JSON.stringify(err.message)
            : err?.message || 'Connection test failed',
      });
    }
  };

  const handleValidateAndSave = async () => {
    setIsValidating(true);
    setValidationError(null);

    try {
      if (selectedProvider === 'ollama') {
        const res = await fetch(`${ollamaUrl}/api/tags`).catch(() => null);
        if (!res || !res.ok) {
          throw new Error(
            'Could not connect to Ollama on ' +
              ollamaUrl +
              '. Please ensure Ollama is running and CORS is enabled via OLLAMA_ORIGINS.',
          );
        }
        localStorage.setItem('framework-engine:ollama-enabled', 'true');
        localStorage.setItem('framework-engine:ollama-url', ollamaUrl);
      } else {
        if (!apiKey.trim()) {
          throw new Error('Please enter a valid API key.');
        }
        const res = await fetch('/api/validate-key', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-provider': selectedProvider,
            'x-api-key': apiKey.trim(),
            'x-ollama-url': ollamaUrl,
          },
        });

        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.success) {
          throw new Error(data.error || `Validation failed (${res.status})`);
        }

        const defaultModelMap: Record<string, string> = {
          openrouter: 'openrouter/auto',
          openai: 'gpt-4o',
          anthropic: 'claude-3-5-sonnet-20241022',
          gemini: 'gemini-2.5-flash',
          ollama: 'llama3.2',
        };

        localStorage.setItem(`framework-engine:api-key:${selectedProvider}`, apiKey.trim());
        localStorage.setItem('framework-engine:default-provider', selectedProvider);
        localStorage.setItem(
          'framework-engine:default-model',
          defaultModelMap[selectedProvider] || data.modelNames?.[0] || 'gpt-4o',
        );
      }

      if (selectedPersonaId) {
        localStorage.setItem('framework-engine:default-persona-id', selectedPersonaId);
      }

      if (systemProfile.trim()) {
        localStorage.setItem('framework-engine:system-profile', systemProfile.trim());
      }

      localStorage.removeItem('framework-engine:has_skipped_onboarding');
      router.push('/');
    } catch (err: any) {
      setValidationError(err.message || 'Validation failed. Please check your credentials.');
    } finally {
      setIsValidating(false);
    }
  };

  const handleSkip = () => {
    if (selectedPersonaId) {
      localStorage.setItem('framework-engine:default-persona-id', selectedPersonaId);
    }
    if (systemProfile.trim()) {
      localStorage.setItem('framework-engine:system-profile', systemProfile.trim());
    }
    localStorage.setItem('framework-engine:has_skipped_onboarding', 'true');
    router.push('/');
  };

  return (
    <div className="flex min-h-screen flex-col justify-between bg-[var(--color-paper)] p-6 text-[var(--color-ink)] md:p-12">
      {/* N9 Edge-Aligned Minimal Navigation Header */}
      <header className="flex items-center justify-between border-b border-[var(--color-border-hairline)] pb-4">
        <div className="font-display text-2xl font-normal tracking-tight">Council of Minds</div>
        <div className="font-mono text-xs uppercase tracking-widest text-[var(--color-ink-muted)]">
          Onboarding Letter & Architecture Setup
        </div>
      </header>

      {/* 12 · Letter Macrostructure Body */}
      <main className="mx-auto my-8 w-full max-w-2xl space-y-6">
        {/* Multi-Step Wizard Indicator */}
        <div className="flex items-center justify-between border-b border-[var(--color-border)] pb-3">
          {[
            { num: 1, label: 'Privacy Architecture' },
            { num: 2, label: 'Provider Setup' },
            { num: 3, label: 'Personalization' },
          ].map((s) => (
            <button
              key={s.num}
              type="button"
              onClick={() => {
                if (s.num < currentStep || s.num === 1) setCurrentStep(s.num as any);
              }}
              className={`flex items-center gap-2 font-mono text-xs transition-colors ${
                currentStep === s.num
                  ? 'font-semibold text-[var(--color-accent)]'
                  : currentStep > s.num
                    ? 'text-[var(--color-ink)] hover:text-[var(--color-accent)]'
                    : 'cursor-not-allowed text-[var(--color-ink-faint)]'
              }`}
            >
              <span
                className={`flex h-5 w-5 items-center justify-center rounded-full border text-[10px] ${
                  currentStep === s.num
                    ? 'border-[var(--color-accent)] bg-[var(--color-accent-subtle)] font-bold text-[var(--color-accent)]'
                    : currentStep > s.num
                      ? 'border-emerald-500 bg-emerald-500/10 text-emerald-600'
                      : 'border-[var(--color-border)] text-[var(--color-ink-faint)]'
                }`}
              >
                {currentStep > s.num ? '✓' : s.num}
              </span>
              <span className="hidden sm:inline">{s.label}</span>
            </button>
          ))}
        </div>

        {/* STEP 1: Privacy Architecture & Local-First Guarantee */}
        {currentStep === 1 && (
          <div className="animate-in fade-in space-y-6 duration-300">
            <div className="space-y-3">
              <div className="flex items-center justify-between font-mono text-xs font-semibold uppercase tracking-widest text-[var(--color-accent)]">
                <span>Step 1 of 3 • Fundamental Architecture</span>
                <span className="font-normal text-[var(--color-ink-muted)]">July 2026</span>
              </div>
              <h1 className="font-display text-3xl font-normal leading-tight text-[var(--color-ink)] md:text-4xl">
                Zero-Database, Local-First Privacy Guarantee.
              </h1>
              <p className="font-body text-sm leading-relaxed text-[var(--color-ink-muted)]">
                Council of Minds is built ground-up on Bring Your Own Key (BYOK) principles. Your
                intellectual artifacts, personas, and conversation logs remain strictly under your
                control.
              </p>
            </div>

            {/* Privacy Pillars Grid */}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <div className="space-y-2 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-paper-2)] p-4">
                <div className="flex items-center gap-2 font-mono text-xs font-semibold text-[var(--color-ink)]">
                  <Lock className="h-4 w-4 text-emerald-600" />
                  100% Client-Side Storage
                </div>
                <p className="text-xs leading-relaxed text-[var(--color-ink-muted)]">
                  All chat history, persona definitions, and rules are stored in your browser’s
                  local IndexedDB. No backend database exists.
                </p>
              </div>

              <div className="space-y-2 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-paper-2)] p-4">
                <div className="flex items-center gap-2 font-mono text-xs font-semibold text-[var(--color-ink)]">
                  <Cpu className="h-4 w-4 text-[var(--color-accent)]" />
                  Stateless API Proxy
                </div>
                <p className="text-xs leading-relaxed text-[var(--color-ink-muted)]">
                  Your API keys only transit in-memory proxy headers during active calls. They are
                  never written to disk or logged.
                </p>
              </div>

              <div className="space-y-2 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-paper-2)] p-4">
                <div className="flex items-center gap-2 font-mono text-xs font-semibold text-[var(--color-ink)]">
                  <Server className="h-4 w-4 text-sky-600" />
                  Local AI Ready
                </div>
                <p className="text-xs leading-relaxed text-[var(--color-ink-muted)]">
                  Connect Ollama, LM Studio, or LocalAI for complete air-gapped zero-cloud execution
                  with zero internet egress.
                </p>
              </div>
            </div>

            {/* Privacy Guarantee Confirmation */}
            <div className="flex items-start gap-3 rounded-[var(--radius-md)] border border-emerald-500/20 bg-emerald-500/5 p-4">
              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
              <div className="space-y-1">
                <div className="font-mono text-xs font-semibold text-emerald-700">
                  Privacy Verification Standard
                </div>
                <p className="text-xs leading-relaxed text-[var(--color-ink-muted)]">
                  You can review your local storage and privacy controls anytime in Settings and the
                  Privacy Memo.
                </p>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex items-center justify-between border-t border-[var(--color-border-hairline)] pt-4">
              <button
                type="button"
                onClick={handleSkip}
                className="rounded text-xs text-[var(--color-ink-muted)] underline hover:text-[var(--color-ink)] focus:outline-none"
              >
                Skip Onboarding (Read-Only Mode)
              </button>

              <button
                type="button"
                onClick={() => setCurrentStep(2)}
                className="btn-hallmark btn-hallmark-primary gap-2 text-xs focus:outline-none"
              >
                I Understand & Agree → Setup Provider
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {/* STEP 2: Provider Setup & Connection Validation */}
        {currentStep === 2 && (
          <div className="animate-in fade-in space-y-6 duration-300">
            <div className="space-y-2">
              <div className="flex items-center justify-between font-mono text-xs font-semibold uppercase tracking-widest text-[var(--color-accent)]">
                <span>Step 2 of 3 • Provider Connection</span>
                <span className="font-normal text-[var(--color-ink-muted)]">BYOK Setup</span>
              </div>
              <h2 className="font-display text-2xl text-[var(--color-ink)]">
                Configure Your First AI Provider
              </h2>
              <p className="text-xs text-[var(--color-ink-muted)]">
                Select your preferred model host. Your API key will be validated and saved locally
                in browser storage.
              </p>
            </div>

            <div className="space-y-6 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-paper-2)] p-6">
              {/* Provider Selection */}
              <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
                {[
                  { id: 'openrouter', label: 'OpenRouter' },
                  { id: 'openai', label: 'OpenAI' },
                  { id: 'anthropic', label: 'Anthropic' },
                  { id: 'gemini', label: 'Google Gemini' },
                  { id: 'ollama', label: 'Ollama (Local)' },
                ].map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      const pId = p.id as any;
                      setSelectedProvider(pId);
                      setValidationError(null);
                      setQuickTestState({ status: 'idle' });
                      if (typeof window !== 'undefined' && pId !== 'ollama') {
                        setApiKey(localStorage.getItem(`framework-engine:api-key:${pId}`) || '');
                      }
                    }}
                    className={`btn-hallmark justify-center text-xs transition-colors focus:outline-none focus:ring-1 focus:ring-[var(--color-focus)] ${
                      selectedProvider === p.id
                        ? 'border-[var(--color-accent)] bg-[var(--color-accent-subtle)] font-semibold text-[var(--color-accent)]'
                        : 'border-[var(--color-border)] text-[var(--color-ink-muted)] hover:border-[var(--color-ink-muted)]'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>

              {/* Key Input Field */}
              {selectedProvider !== 'ollama' ? (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <label className="font-mono text-[var(--color-ink-muted)]">
                      API Key ({selectedProvider.toUpperCase()})
                    </label>
                    <a
                      href={
                        selectedProvider === 'openrouter'
                          ? 'https://openrouter.ai/keys'
                          : selectedProvider === 'openai'
                            ? 'https://platform.openai.com/api-keys'
                            : selectedProvider === 'anthropic'
                              ? 'https://console.anthropic.com/settings/keys'
                              : 'https://aistudio.google.com/app/apikey'
                      }
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded text-[var(--color-accent)] hover:underline focus:outline-none"
                    >
                      Get API Key <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                  <div className="relative">
                    <input
                      type={showKey ? 'text' : 'password'}
                      value={apiKey}
                      onChange={(e) => setApiKey(e.target.value)}
                      placeholder={`sk-...`}
                      className="w-full rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-paper)] px-3 py-2 font-mono text-sm text-[var(--color-ink)] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowKey(!showKey)}
                      className="absolute right-3 top-2.5 text-[var(--color-ink-muted)] hover:text-[var(--color-ink)]"
                      aria-label={showKey ? 'Hide key' : 'Show key'}
                    >
                      {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  <label className="block font-mono text-xs text-[var(--color-ink-muted)]">
                    Ollama Local Server URL
                  </label>
                  <input
                    type="text"
                    value={ollamaUrl}
                    onChange={(e) => setOllamaUrl(e.target.value)}
                    className="w-full rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-paper)] px-3 py-2 font-mono text-sm text-[var(--color-ink)] focus:outline-none"
                  />
                  <p className="text-xs text-[var(--color-ink-faint)]">
                    Ensure Ollama is running and CORS is enabled:{' '}
                    <code className="bg-[var(--color-paper-3)] px-1 font-mono">
                      OLLAMA_ORIGINS="{typeof window !== 'undefined' ? window.location.origin : '*'}
                      " ollama serve
                    </code>
                  </p>
                </div>
              )}

              {/* Quick-Test Connection Action */}
              <div className="flex flex-col items-start justify-between gap-3 border-t border-[var(--color-border-hairline)] pt-2 sm:flex-row sm:items-center">
                <button
                  type="button"
                  onClick={handleQuickTestConnection}
                  disabled={
                    quickTestState.status === 'testing' ||
                    (selectedProvider !== 'ollama' && !apiKey.trim())
                  }
                  className="btn-hallmark gap-1.5 text-xs focus:outline-none disabled:opacity-40"
                >
                  <Zap className="h-3.5 w-3.5 text-[var(--color-accent)]" />
                  {quickTestState.status === 'testing'
                    ? 'Testing Connection...'
                    : 'Quick-Test Connection (1-token echo)'}
                </button>

                {quickTestState.status === 'success' && (
                  <span className="flex items-center gap-1.5 rounded border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 font-mono text-xs text-emerald-600">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {quickTestState.message}
                  </span>
                )}

                {quickTestState.status === 'error' && (
                  <span className="bg-[var(--color-error)]/10 border-[var(--color-error)]/20 rounded border px-2.5 py-1 font-mono text-xs text-[var(--color-error)]">
                    ✕ {quickTestState.message}
                  </span>
                )}
              </div>

              {validationError && (
                <div className="bg-[var(--color-error)]/10 border-[var(--color-error)]/20 rounded-[var(--radius-sm)] border p-3 text-xs text-[var(--color-error)]">
                  {validationError}
                </div>
              )}
            </div>

            {/* Navigation Buttons */}
            <div className="flex items-center justify-between border-t border-[var(--color-border-hairline)] pt-4">
              <button
                type="button"
                onClick={() => setCurrentStep(1)}
                className="btn-hallmark gap-1 text-xs focus:outline-none"
              >
                <ChevronLeft className="h-4 w-4" /> Back
              </button>

              <button
                type="button"
                onClick={() => setCurrentStep(3)}
                className="btn-hallmark btn-hallmark-primary gap-2 text-xs focus:outline-none"
              >
                Continue to Personalization <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {/* STEP 3: Personalization & Initial Persona Setup */}
        {currentStep === 3 && (
          <div className="animate-in fade-in space-y-6 duration-300">
            <div className="space-y-2">
              <div className="flex items-center justify-between font-mono text-xs font-semibold uppercase tracking-widest text-[var(--color-accent)]">
                <span>Step 3 of 3 • Personalization</span>
                <span className="font-normal text-[var(--color-ink-muted)]">
                  Thought Partner Setup
                </span>
              </div>
              <h2 className="font-display text-2xl text-[var(--color-ink)]">
                Choose Default Persona & System Context
              </h2>
              <p className="text-xs text-[var(--color-ink-muted)]">
                Select your primary 1-on-1 dialogue partner and add optional context about yourself.
              </p>
            </div>

            <div className="space-y-6 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-paper-2)] p-6">
              {/* Default Persona Selection */}
              <div className="space-y-2">
                <div className="flex items-center justify-between font-mono text-xs text-[var(--color-ink-muted)]">
                  <span className="flex items-center gap-1.5 font-semibold text-[var(--color-ink)]">
                    <UserCheck className="h-3.5 w-3.5 text-[var(--color-accent)]" /> Choose Default
                    Thought Partner
                  </span>
                  <span>1-on-1 Chats</span>
                </div>
                <select
                  value={selectedPersonaId}
                  onChange={(e) => setSelectedPersonaId(e.target.value)}
                  className="w-full rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-paper)] px-3 py-2 font-mono text-xs text-[var(--color-ink)] focus:outline-none"
                >
                  {personas.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.isSystem || p.id.startsWith('persona-') ? '⚡' : '🎨'} {p.name} — {p.role}
                    </option>
                  ))}
                </select>
              </div>

              {/* Personal System Profile Textarea */}
              <div className="space-y-2 border-t border-[var(--color-border-hairline)] pt-2">
                <div className="flex items-center gap-2 font-mono text-xs text-[var(--color-ink-muted)]">
                  <User className="h-3.5 w-3.5 text-[var(--color-accent)]" /> Personal System
                  Profile (Optional)
                </div>
                <textarea
                  rows={3}
                  value={systemProfile}
                  onChange={(e) => setSystemProfile(e.target.value)}
                  placeholder="e.g. I am a founder building open source products. Include my background context when personas respond..."
                  className="w-full rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-paper)] p-2.5 font-mono text-xs text-[var(--color-ink)] focus:outline-none"
                />
              </div>

              {validationError && (
                <div className="bg-[var(--color-error)]/10 border-[var(--color-error)]/20 rounded-[var(--radius-sm)] border p-3 text-xs text-[var(--color-error)]">
                  {validationError}
                </div>
              )}
            </div>

            {/* Action Buttons */}
            <div className="flex items-center justify-between border-t border-[var(--color-border-hairline)] pt-4">
              <button
                type="button"
                onClick={() => setCurrentStep(2)}
                className="btn-hallmark gap-1 text-xs focus:outline-none"
              >
                <ChevronLeft className="h-4 w-4" /> Back
              </button>

              <button
                type="button"
                onClick={handleValidateAndSave}
                disabled={isValidating}
                className="btn-hallmark btn-hallmark-primary gap-2 text-xs focus:outline-none disabled:opacity-40"
              >
                {isValidating ? 'Validating & Launching...' : 'Validate & Finish Setup'}
                <CheckCircle2 className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </main>

      {/* Ft6 Letter Close Footer */}
      <footer className="flex flex-col items-center justify-between border-t border-[var(--color-border-hairline)] pt-4 font-mono text-xs text-[var(--color-ink-faint)] md:flex-row">
        <div>Council of Minds — 100% Client-Side Open Source Architecture</div>
        <div>Store it locally, proxy it statelessly, make it beautiful.</div>
      </footer>
    </div>
  );
}
