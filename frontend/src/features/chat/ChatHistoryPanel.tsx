import { PanelLeftClose, Plus, Trash2 } from 'lucide-react';
import type { Conversation } from '../../lib/demo-domain';

export function ChatHistoryPanel({ courseName, conversations, activeId, pending, onSelect, onNew, onDelete, onHide }: {
  courseName: string; conversations: Conversation[]; activeId: string | null; pending: boolean;
  onSelect: (id: string | null) => void; onNew: () => void; onDelete: (conversation: Conversation) => void; onHide: () => void;
}) {
  const starts = [0, 1, 7].map(days => {
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() - days);
    return date.getTime();
  });
  const groups = ['Hôm nay', 'Hôm qua', '7 ngày qua', 'Trước đó'].map((label, index) => ({
    label,
    items: conversations.filter(conversation => {
      const time = Date.parse(conversation.updatedAt);
      return time >= (starts[index] ?? -Infinity) && time < (starts[index - 1] ?? Infinity);
    }),
  }));
  return <aside className="chat-history-panel panel" aria-label="Lịch sử chat">
    <header className="panel-heading"><h2>Lịch sử chat</h2><button className="icon-button" onClick={onHide} aria-label="Thu gọn lịch sử chat"><PanelLeftClose size={17} /></button></header>
    <div className="chat-history-body">
      <button className="button button-secondary history-new-chat" disabled={pending} onClick={onNew}><Plus size={17} /> Chat mới</button>
      {groups.map((group, index) => (group.items.length > 0 || (index === 0 && !activeId)) && <section className="chat-history-group" key={group.label}>
        <h3>{group.label}</h3>
        {index === 0 && !activeId && <button className="history-conversation is-current" aria-current="page" disabled={pending} onClick={() => onSelect(null)}>Cuộc trò chuyện mới</button>}
        {group.items.map(conversation => <div key={conversation.id} className={`history-row ${conversation.id === activeId ? 'is-current' : ''}`}><button className={`history-conversation ${conversation.id === activeId ? 'is-current' : ''}`} title={conversation.title} aria-current={conversation.id === activeId ? 'page' : undefined} disabled={pending} onClick={() => onSelect(conversation.id)}>{conversation.title}</button><button className="icon-button history-delete" aria-label={`Xóa cuộc trò chuyện ${conversation.title}`} title="Xóa cuộc trò chuyện" disabled={pending} onClick={() => onDelete(conversation)}><Trash2 size={13} /></button></div>)}
      </section>)}
    </div>
    <footer className="chat-history-footer">Lịch sử của môn {courseName}</footer>
  </aside>;
}
