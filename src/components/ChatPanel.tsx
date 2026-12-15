import React, { useEffect, useRef, useState } from 'react';
import { Bot, Image as ImageIcon, Send, ShieldCheck, Sparkles, UserCheck } from 'lucide-react';
import { useTitanStore } from '../store/useTitanStore';
import type { Message, User } from '../types/titan';

interface ContactEntry {
  user: User;
  conversationId: string | null;
  lastMessagePreview: string;
  lastMessageAt: string | null;
}

interface BotChatItem {
  id: string;
  sender: 'user' | 'bot';
  body: string;
  imageUrl?: string | null;
  createdAt: string;
  suggestions?: string[];
  escalateRecommended?: boolean;
  originalUserQuestion?: string;
}

interface AssistantApiResponse {
  answer: string;
  imageUrl?: string | null;
  suggestions?: string[];
  escalateRecommended?: boolean;
  isAfterHours?: boolean;
}

export const ChatPanel: React.FC = () => {
  const apiFetch = useTitanStore((s) => s.apiFetch);
  const currentUser = useTitanStore((s) => s.user);
  const socket = useTitanStore((s) => s.socket);

  const [mode, setMode] = useState<'assistant' | 'direct'>('assistant');
  const [contacts, setContacts] = useState<ContactEntry[]>([]);
  const [contactSearch, setContactSearch] = useState('');
  const [selectedPeer, setSelectedPeer] = useState<User | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState('');
  const [mediaUrl, setMediaUrl] = useState('');
  const [showMediaInput, setShowMediaInput] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const [botMessages, setBotMessages] = useState<BotChatItem[]>(() => [
    {
      id: 'welcome-bot',
      sender: 'bot',
      body:
        '👋 ¡Hola! Soy tu **Asistente Titan 24/7**. Estoy disponible a cualquier hora (incluso si entrenas de madrugada) para revisar tu membresía, sugerirte ejercicios alternativos si una máquina está ocupada o calcular tus cargas 1RM.',
      createdAt: new Date().toISOString(),
      suggestions: ['Mi membresía', 'Alternativa de ejercicio', 'Calcular 1RM', 'Planes disponibles'],
    },
  ]);
  const [botInput, setBotInput] = useState('');
  const [botLoading, setBotLoading] = useState(false);
  const [escalateNotice, setEscalateNotice] = useState('');

  useEffect(() => {
    let mounted = true;
    apiFetch<{ contacts: ContactEntry[] }>('/api/messages/contacts')
      .then((res) => {
        if (!mounted) return;
        setContacts(res.contacts);
        if (res.contacts.length > 0 && !selectedPeer) {
          setSelectedPeer(res.contacts[0].user);
        }
      })
      .catch((err) => {
        if (mounted) setError(err instanceof Error ? err.message : 'Error cargando contactos');
      });

    apiFetch<{ suggestions?: string[] }>('/api/assistant/suggestions')
      .then((res) => {
        if (!mounted || !res.suggestions || res.suggestions.length === 0) return;
        setBotMessages((prev) =>
          prev.map((m, idx) => (idx === 0 ? { ...m, suggestions: res.suggestions } : m)),
        );
      })
      .catch(() => {
        // ignore optional suggestions fetch error
      });
    return () => {
      mounted = false;
    };
  }, [apiFetch]);

  useEffect(() => {
    if (!selectedPeer) return;
    let mounted = true;
    apiFetch<{ messages: Message[] }>(`/api/messages/thread/${selectedPeer.id}`)
      .then((res) => {
        if (mounted) setMessages(res.messages);
      })
      .catch((err) => {
        if (mounted) setError(err instanceof Error ? err.message : 'Error cargando conversación');
      });
    return () => {
      mounted = false;
    };
  }, [apiFetch, selectedPeer]);

  useEffect(() => {
    if (!socket) return;
    const onIncoming = (msg: Message) => {
      setMessages((prev) => {
        if (prev.some((m) => m.id === msg.id)) return prev;
        if (
          selectedPeer &&
          ((msg.senderId === selectedPeer.id && msg.receiverId === currentUser?.id) ||
            (msg.senderId === currentUser?.id && msg.receiverId === selectedPeer.id))
        ) {
          return [...prev, msg];
        }
        return prev;
      });
      setContacts((prev) =>
        prev.map((c) =>
          c.user.id === msg.senderId || c.user.id === msg.receiverId
            ? { ...c, lastMessagePreview: msg.body, lastMessageAt: msg.createdAt }
            : c,
        ),
      );
    };
    socket.on('chat:message', onIncoming);
    return () => {
      socket.off('chat:message', onIncoming);
    };
  }, [socket, selectedPeer, currentUser?.id]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, botMessages.length, mode]);

  const askAssistant = async (questionText: string) => {
    const clean = questionText.trim();
    if (!clean || botLoading) return;
    setBotLoading(true);
    setEscalateNotice('');
    const userItem: BotChatItem = {
      id: `u-${Date.now()}`,
      sender: 'user',
      body: clean,
      createdAt: new Date().toISOString(),
    };
    setBotMessages((prev) => [...prev, userItem]);
    setBotInput('');

    try {
      const res = await apiFetch<AssistantApiResponse>('/api/assistant/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: clean }),
      });
      setBotMessages((prev) => [
        ...prev,
        {
          id: `b-${Date.now()}`,
          sender: 'bot',
          body: res.answer,
          imageUrl: res.imageUrl || null,
          createdAt: new Date().toISOString(),
          suggestions: res.suggestions,
          escalateRecommended: res.escalateRecommended,
          originalUserQuestion: clean,
        },
      ]);
    } catch (err) {
      setBotMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          sender: 'bot',
          body: err instanceof Error ? err.message : 'No pude procesar la consulta en este momento.',
          createdAt: new Date().toISOString(),
        },
      ]);
    } finally {
      setBotLoading(false);
    }
  };

  const handleEscalateToCoach = (questionToForward?: string) => {
    if (contacts.length === 0) {
      setEscalateNotice('Aún no tienes un coach o administrador asignado en tus contactos.');
      return;
    }
    const target = selectedPeer || contacts[0].user;
    setSelectedPeer(target);
    if (questionToForward) {
      setText(`Consulta desde Asistente 24/7: ${questionToForward}`);
    }
    setMode('direct');
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPeer || !text.trim() || sending) return;
    setSending(true);
    setError('');
    try {
      const cleanMedia = mediaUrl.trim() || undefined;
      if (socket?.connected) {
        await new Promise<void>((resolve, reject) => {
          socket.emit(
            'chat:send',
            {
              receiverId: selectedPeer.id,
              body: text.trim(),
              mediaUrl: cleanMedia,
              mediaKind: cleanMedia ? 'image' : undefined,
            },
            (ack: { ok: boolean; error?: string }) => {
              if (ack.ok) resolve();
              else reject(new Error(ack.error || 'No se pudo enviar'));
            },
          );
        });
      } else {
        const res = await apiFetch<{ message: Message }>('/api/messages', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            receiverId: selectedPeer.id,
            body: text.trim(),
            mediaUrl: cleanMedia,
            mediaKind: cleanMedia ? 'image' : undefined,
          }),
        });
        setMessages((prev) => (prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]));
      }
      setText('');
      setMediaUrl('');
      setShowMediaInput(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error enviando mensaje');
    } finally {
      setSending(false);
    }
  };

  const renderFormattedBody = (raw: string) => {
    return raw.split('\n').map((line, i) => {
      const parts = line.split(/(\*\*[^*]+\*\*)/g);
      return (
        <p key={i} className="leading-relaxed break-words">
          {parts.map((part, idx) =>
            part.startsWith('**') && part.endsWith('**') ? (
              <strong key={idx} className="font-bold">
                {part.slice(2, -2)}
              </strong>
            ) : (
              <React.Fragment key={idx}>{part}</React.Fragment>
            ),
          )}
        </p>
      );
    });
  };

  return (
    <div
      className="rounded-2xl border border-white/10 overflow-hidden grid grid-cols-1 md:grid-cols-3 min-h-[500px]"
      style={{ backgroundColor: 'var(--titan-surface)' }}
    >
      <div className="border-b md:border-b-0 md:border-r border-white/10 p-3 space-y-2">
        <div className="px-2 py-1 flex items-center justify-between">
          <h3 className="text-xs font-semibold text-zinc-400">Canales de Soporte</h3>
          <ShieldCheck className="w-4 h-4 text-emerald-400" />
        </div>

        {/* Canal Asistente 24/7 */}
        <button
          type="button"
          onClick={() => setMode('assistant')}
          className={`w-full text-left p-2.5 rounded-xl flex items-center gap-3 min-h-[56px] transition-colors border ${
            mode === 'assistant'
              ? 'bg-white/10 text-white border-white/20'
              : 'hover:bg-white/5 text-zinc-300 border-transparent'
          }`}
        >
          <div
            className="w-9 h-9 rounded-full flex items-center justify-center text-zinc-950 shrink-0"
            style={{ backgroundColor: 'var(--titan-primary)' }}
          >
            <Bot className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-bold truncate">Asistente Titan 24/7</span>
              <span className="px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-emerald-500/20 text-emerald-300 shrink-0">
                En línea
              </span>
            </div>
            <p className="text-xs text-zinc-400 truncate">Respuestas inmediatas día y noche</p>
          </div>
        </button>

        <div className="pt-2 border-t border-white/10">
          <div className="px-2 pb-2 space-y-1.5">
            <p className="text-[11px] font-semibold text-zinc-400">
              Chat Directo (Horario del Gym)
            </p>
            {contacts.length > 0 && (
              <input
                type="search"
                value={contactSearch}
                onChange={(e) => setContactSearch(e.target.value)}
                placeholder="Buscar por nombre o rol..."
                className="w-full min-h-[34px] rounded-xl border border-white/10 bg-black/35 px-3 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/25"
              />
            )}
          </div>
          {contacts.length === 0 ? (
            <p className="text-xs text-zinc-500 px-2 py-3">
              Sin contactos humanos disponibles todavía.
            </p>
          ) : (() => {
            const q = contactSearch.trim().toLowerCase();
            const filteredContacts = q
              ? contacts.filter(
                  (c) =>
                    c.user.name.toLowerCase().includes(q) ||
                    c.user.email.toLowerCase().includes(q) ||
                    c.user.role.toLowerCase().includes(q),
                )
              : contacts;
            if (filteredContacts.length === 0) {
              return (
                <p className="text-xs text-zinc-500 px-2 py-3">
                  No se encontraron contactos con "{contactSearch}".
                </p>
              );
            }
            return (
              <div className="space-y-1">
                {filteredContacts.map((c) => {
                const active = mode === 'direct' && selectedPeer?.id === c.user.id;
                return (
                  <button
                    key={c.user.id}
                    type="button"
                    onClick={() => {
                      setSelectedPeer(c.user);
                      setMode('direct');
                    }}
                    className={`w-full text-left p-2.5 rounded-xl flex items-center gap-3 min-h-[56px] transition-colors ${
                      active ? 'bg-white/10 text-white' : 'hover:bg-white/5 text-zinc-300'
                    }`}
                  >
                    <img
                      src={c.user.avatarUrl}
                      alt={c.user.name}
                      referrerPolicy="no-referrer"
                      className="w-9 h-9 rounded-full object-cover border border-white/10 shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-medium truncate">{c.user.name}</span>
                        <span className="text-[10px] text-zinc-500 shrink-0">
                          {c.user.role === 'trainer' ? 'Coach' : c.user.role === 'athlete' ? 'Atleta' : 'Admin'}
                        </span>
                      </div>
                      <p className="text-xs text-zinc-400 truncate">{c.lastMessagePreview}</p>
                    </div>
                  </button>
                );
              })}
              </div>
            );
          })()}
        </div>
      </div>

      <div className="md:col-span-2 flex flex-col h-[500px]">
        {mode === 'assistant' ? (
          <>
            <div className="px-4 py-3 border-b border-white/10 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4" style={{ color: 'var(--titan-primary)' }} />
                <div>
                  <h4 className="text-sm font-bold text-white">Asistente Inteligente 24/7</h4>
                  <p className="text-xs text-zinc-400">
                    Membresía · Alternativas de máquinas · Cálculo 1RM · Descansos
                  </p>
                </div>
              </div>
              {contacts.length > 0 && (
                <button
                  type="button"
                  onClick={() => handleEscalateToCoach()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-white/15 bg-white/5 text-xs font-semibold text-zinc-200 hover:bg-white/10"
                >
                  <UserCheck className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Escribir al Coach</span>
                </button>
              )}
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {botMessages.map((bm) => {
                const mine = bm.sender === 'user';
                return (
                  <div key={bm.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                    <div
                      className={`max-w-[86%] rounded-2xl px-3.5 py-2.5 text-sm space-y-2 ${
                        mine ? 'text-zinc-950 font-medium' : 'bg-white/10 text-zinc-100'
                      }`}
                      style={mine ? { backgroundColor: 'var(--titan-primary)' } : undefined}
                    >
                      {bm.imageUrl && (
                        <a href={bm.imageUrl} target="_blank" rel="noopener noreferrer" className="block">
                          <img
                            src={bm.imageUrl}
                            alt="Flyer informativo"
                            referrerPolicy="no-referrer"
                            className="rounded-xl max-h-60 w-full object-contain bg-black/40 border border-white/10"
                          />
                        </a>
                      )}
                      <div className="space-y-1">{renderFormattedBody(bm.body)}</div>

                      {!mine && bm.suggestions && bm.suggestions.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {bm.suggestions.map((sug) => (
                            <button
                              key={sug}
                              type="button"
                              onClick={() => void askAssistant(sug)}
                              className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-black/35 border border-white/15 text-zinc-200 hover:bg-black/55"
                            >
                              {sug}
                            </button>
                          ))}
                        </div>
                      )}

                      {!mine && bm.escalateRecommended && contacts.length > 0 && (
                        <div className="pt-1">
                          <button
                            type="button"
                            onClick={() => handleEscalateToCoach(bm.originalUserQuestion)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-zinc-950"
                            style={{ backgroundColor: 'var(--titan-primary)' }}
                          >
                            <UserCheck className="w-3.5 h-3.5" />
                            <span>Enviar esta consulta al Coach</span>
                          </button>
                        </div>
                      )}

                      <p className={`text-[10px] font-mono-tabular ${mine ? 'text-zinc-900/75' : 'text-zinc-400'}`}>
                        {new Date(bm.createdAt).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}
                      </p>
                    </div>
                  </div>
                );
              })}
              {botLoading && (
                <div className="text-xs text-zinc-400 px-2">Consultando datos del gimnasio...</div>
              )}
              <div ref={bottomRef} />
            </div>

            {escalateNotice && (
              <p className="px-4 py-1 text-xs text-amber-300">{escalateNotice}</p>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void askAssistant(botInput);
              }}
              className="p-3 border-t border-white/10 flex items-center gap-2"
            >
              <input
                type="text"
                value={botInput}
                onChange={(e) => setBotInput(e.target.value)}
                placeholder="Ej. ¿Cuándo vence mi plan?, Alternativa pecho, 80 kg a 8 reps..."
                className="flex-1 min-h-[48px] rounded-xl border border-white/10 bg-black/30 px-3.5 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30"
              />
              <button
                type="submit"
                disabled={botLoading || !botInput.trim()}
                className="min-h-[48px] px-4 rounded-xl font-semibold text-sm text-zinc-950 disabled:opacity-40 flex items-center gap-1.5 shrink-0"
                style={{ backgroundColor: 'var(--titan-primary)' }}
              >
                <Send className="w-4 h-4" />
                <span className="hidden sm:inline">Preguntar</span>
              </button>
            </form>
          </>
        ) : selectedPeer ? (
          <>
            <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-semibold text-white">{selectedPeer.name}</h4>
                <p className="text-xs text-zinc-400">
                  Canal directo 1-a-1 · Si escribes fuera de horario, responderá a primera hora
                </p>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {messages.length === 0 ? (
                <p className="text-xs text-zinc-500 text-center py-12">
                  Inicia la conversación con {selectedPeer.name}.
                </p>
              ) : (
                messages.map((m) => {
                  const mine = m.senderId === currentUser?.id;
                  return (
                    <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                      <div
                        className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 text-sm space-y-1.5 ${
                          mine ? 'text-zinc-950 font-medium' : 'bg-white/10 text-zinc-100'
                        }`}
                        style={mine ? { backgroundColor: 'var(--titan-primary)' } : undefined}
                      >
                        {m.mediaUrl && (
                          <img
                            src={m.mediaUrl}
                            alt="Adjunto"
                            referrerPolicy="no-referrer"
                            className="rounded-lg max-h-44 object-cover border border-black/10"
                          />
                        )}
                        <p className="leading-relaxed break-words">{m.body}</p>
                        <p className={`text-[10px] font-mono-tabular ${mine ? 'text-zinc-900/75' : 'text-zinc-400'}`}>
                          {new Date(m.createdAt).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}
                        </p>
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={bottomRef} />
            </div>

            {error && <p className="px-4 py-1 text-xs text-rose-400">{error}</p>}

            <form onSubmit={handleSend} className="p-3 border-t border-white/10 space-y-2">
              {showMediaInput && (
                <input
                  type="url"
                  value={mediaUrl}
                  onChange={(e) => setMediaUrl(e.target.value)}
                  placeholder="URL de imagen o demostración técnica (opcional)"
                  className="w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30"
                />
              )}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowMediaInput((v) => !v)}
                  aria-label="Adjuntar imagen"
                  className="min-h-[48px] min-w-[48px] rounded-xl border border-white/10 bg-white/5 text-zinc-300 hover:text-white flex items-center justify-center shrink-0"
                >
                  <ImageIcon className="w-4 h-4" />
                </button>
                <input
                  type="text"
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder={`Mensaje para ${selectedPeer.name}...`}
                  className="flex-1 min-h-[48px] rounded-xl border border-white/10 bg-black/30 px-3.5 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30"
                />
                <button
                  type="submit"
                  disabled={sending || !text.trim()}
                  className="min-h-[48px] px-4 rounded-xl font-semibold text-sm text-zinc-950 disabled:opacity-40 flex items-center gap-1.5 shrink-0"
                  style={{ backgroundColor: 'var(--titan-primary)' }}
                >
                  <Send className="w-4 h-4" />
                  <span className="hidden sm:inline">Enviar</span>
                </button>
              </div>
            </form>
          </>
        ) : (
          <div className="flex-1 flex items-center justify-center text-sm text-zinc-500 p-6">
            Selecciona una conversación o usa el Asistente Titan 24/7.
          </div>
        )}
      </div>
    </div>
  );
};