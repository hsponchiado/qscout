"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { MessageCircle, X, Send } from "lucide-react";
import { getSupabaseClient, loadProfile, type StudentProfile } from "../lib/profile";
import { buildSafeProfileSubset, type SafeProfile } from "../lib/chat";
import styles from "./ChatAssistant.module.css";

type ChatMessage = { role: "user" | "assistant"; text: string };

function renderMessageText(text: string) {
  const parts: (string | { label: string; href: string })[] = [];
  const linkPattern = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = linkPattern.exec(text)) !== null) {
    if (match.index > lastIndex) parts.push(text.slice(lastIndex, match.index));
    parts.push({ label: match[1], href: match[2] });
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < text.length) parts.push(text.slice(lastIndex));
  return parts.map((part, index) =>
    typeof part === "string" ? <span key={index}>{part}</span> : <a key={index} href={part.href} rel="noreferrer">{part.label}</a>
  );
}

export function ChatAssistant() {
  const [userId, setUserId] = useState<string | null>(null);
  const [profile, setProfile] = useState<StudentProfile | null>(null);
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const launcherRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    supabase.auth.getUser().then(({ data }) => setUserId(data.user?.id ?? null));
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => setUserId(session?.user?.id ?? null));
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (userId) loadProfile(userId).then(setProfile);
    else setProfile(null);
  }, [userId]);

  // Onboarding saves a profile without a full page reload, so `userId` never changes here
  // to re-trigger the effect above -- listen for the save directly instead.
  useEffect(() => {
    if (!userId) return;
    const onProfileSaved = () => loadProfile(userId).then(setProfile);
    window.addEventListener("qscout-profile-saved", onProfileSaved);
    return () => window.removeEventListener("qscout-profile-saved", onProfileSaved);
  }, [userId]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [messages, sending]);

  useEffect(() => {
    if (!open) return;
    const panel = panelRef.current;
    if (!panel) return;
    const getFocusable = () => Array.from(panel.querySelectorAll<HTMLElement>('input, button, a[href], [tabindex]:not([tabindex="-1"])')).filter((element) => !element.hasAttribute("disabled"));
    getFocusable()[0]?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setOpen(false);
        launcherRef.current?.focus();
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = getFocusable();
      if (focusable.length === 0) {
        event.preventDefault();
        panel.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

  if (!userId || !profile) return null;

  const send = async (event: FormEvent) => {
    event.preventDefault();
    const text = input.trim();
    if (!text || sending) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;
    setError(null);
    setInput("");
    const nextMessages: ChatMessage[] = [...messages, { role: "user", text }];
    setMessages(nextMessages);
    setSending(true);
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token;
    if (!token) {
      setSending(false);
      setError("You need to be signed in to chat.");
      return;
    }
    const safeProfile: SafeProfile = profile ? buildSafeProfileSubset(profile) : {};
    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ messages: nextMessages, profile: safeProfile }),
      });
      const data = await response.json();
      setSending(false);
      if (!response.ok) {
        setError(data.error ?? "Something went wrong. Please try again in a moment.");
        return;
      }
      setMessages((current) => [...current, { role: "assistant", text: data.reply }]);
    } catch (fetchError) {
      console.error(fetchError);
      setSending(false);
      setError("Something went wrong. Please try again in a moment.");
    }
  };

  return <>
    <button type="button" className={styles.launcher} ref={launcherRef} data-tour-step="chat-launcher" onClick={() => setOpen((value) => !value)} aria-label={open ? "Close chat assistant" : "Open chat assistant"}>
      {open ? <X size={20} /> : <MessageCircle size={20} />}
    </button>
    <div className={styles.panel} data-open={open} aria-hidden={!open} ref={panelRef} role="dialog" aria-modal="false" aria-label="QScout Assistant" tabIndex={-1}>
      <p className={styles.header}>QScout Assistant</p>
      <div className={styles.messages} ref={listRef} aria-live="polite">
        {messages.length === 0 && <p className={styles.empty}>Ask about scholarships, deadlines, or eligibility.</p>}
        {messages.map((message, index) => (
          <p key={index} className={message.role === "user" ? styles.userMessage : styles.assistantMessage}>
            {renderMessageText(message.text)}
          </p>
        ))}
        {sending && <p className={styles.assistantMessage} role="img" aria-label="Assistant is typing">
          <span className={styles.typingDot} />
          <span className={styles.typingDot} />
          <span className={styles.typingDot} />
        </p>}
      </div>
      {error && <p className={styles.error} role="alert">{error}</p>}
      <form onSubmit={send} className={styles.inputRow}>
        <input value={input} onChange={(event) => setInput(event.target.value)} placeholder="Ask a question…" disabled={sending} />
        <button type="submit" disabled={sending || !input.trim()} aria-label="Send"><Send size={16} /></button>
      </form>
      <p className={styles.disclaimer}>QScout is not affiliated with Queen&apos;s University. Answers are guidance based on published scholarship info — always confirm on the official page.</p>
    </div>
  </>;
}
