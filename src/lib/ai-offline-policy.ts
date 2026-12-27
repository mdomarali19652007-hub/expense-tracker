import type { ChatMessage } from './ai-entry';

export function shouldQueueAiFailure(input: {
  retryable: boolean;
  native: boolean;
  retryingQueuedTask: boolean;
  text: string;
  hasPhoto: boolean;
}) {
  return input.retryable && input.native && !input.retryingQueuedTask
    && !!input.text.trim() && !input.hasPhoto;
}

export function queuedTaskNeedsChatMessage(last: ChatMessage | undefined, taskText: string) {
  return !(last?.from === 'user' && last.text === taskText);
}
