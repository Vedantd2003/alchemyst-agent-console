'use client';

import { useWebSocket } from '@/hooks/useWebSocket';
import { MessageInput } from './MessageInput';
import { MessageList } from './MessageList';

export function ChatPanel() {
  const { sendMessage } = useWebSocket();

  return (
    <div className="flex h-full flex-col bg-slate-950">
      <div className="flex-1 overflow-hidden">
        <MessageList />
      </div>
      <MessageInput onSend={sendMessage} />
    </div>
  );
}
