import { useSyncExternalStore } from 'react';

import type { ChatMessage } from './ai-entry';

/**
 * The AI chat, kept while the app is open so closing the screen doesn't lose it. It's never written
 * to the phone's storage: what was added is in the transactions, and the rest isn't worth keeping.
 */
let messages: ChatMessage[] = [];
const listeners = new Set<() => void>();

export const chatNow = () => messages;

export function setChat(next: ChatMessage[]) {
  messages = next;
  listeners.forEach((l) => l());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const useChat = () => useSyncExternalStore(subscribe, chatNow, chatNow);
