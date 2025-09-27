import { WebClient } from '@slack/web-api';
import type { AppMentionEvent } from '@slack/types';

export async function formatMessages(event: AppMentionEvent, client: WebClient): Promise<{ text: string; user: string; ts: string; }[]> {
  if (event.thread_ts) {
    const threadReplies = await client.conversations.replies({
      channel: event.channel,
      ts: event.thread_ts,
    });

    if (threadReplies.ok && threadReplies.messages) {
      return threadReplies.messages
        .filter((message) => Boolean(message.text && message.user && message.ts) 
          && parseFloat(message.ts!) <= parseFloat(event.ts))
        .map((message) => ({ text: message.text!, user: message.user!, ts: message.ts! }));
    }
  }

  if (event.text && event.user && event.ts) {
    return [{ text: event.text, user: event.user, ts: event.ts! }];
  }

  return [];
}
