import { useEffect, useRef, useState } from 'react';
import { MoreHorizontal, PanelLeftClose, Pencil, Pin, PinOff, Plus, Trash2 } from 'lucide-react';
import { useMenuDismiss } from '../../components/use-menu-dismiss';
import { MAX_CHAT_TITLE, type Conversation } from '../../lib/domain';

const GROUP_LABELS = ['Hôm nay', 'Hôm qua', '7 ngày qua', 'Trước đó'];

/** Nhóm cuộc trò chuyện theo thời điểm cập nhật: hôm nay / hôm qua / 7 ngày qua / trước đó */
function groupConversations(conversations: Conversation[]) {
  const starts = [0, 1, 7].map(days => {
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() - days);
    return date.getTime();
  });
  return GROUP_LABELS.map((label, index) => ({
    label,
    items: conversations.filter(conversation => {
      const time = Date.parse(conversation.updatedAt);
      return time >= (starts[index] ?? -Infinity) && time < (starts[index - 1] ?? Infinity);
    }),
  }));
}

/** Ô sửa tên tại chỗ: Enter lưu, Esc hủy, bấm ra ngoài cũng lưu */
function RenameInput({ initial, onSave, onCancel }: { initial: string; onSave: (title: string) => void; onCancel: () => void }) {
  const [value, setValue] = useState(initial);
  const input = useRef<HTMLInputElement>(null);
  const done = useRef(false);

  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, []);

  function finish(save: boolean) {
    if (done.current) return;
    done.current = true;
    const title = value.trim();
    if (save && title && title !== initial) onSave(title);
    else onCancel();
  }

  return (
    <input
      ref={input}
      className="history-rename"
      aria-label="Tên mới của cuộc trò chuyện"
      value={value}
      maxLength={MAX_CHAT_TITLE}
      onChange={e => setValue(e.target.value)}
      onKeyDown={e => {
        if (e.key === 'Enter') {
          e.preventDefault();
          finish(true);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          finish(false);
        }
      }}
      onBlur={() => finish(true)}
    />
  );
}

export function ChatHistoryPanel({
  courseName,
  conversations,
  activeId,
  pending,
  pinnedIds,
  onSelect,
  onNew,
  onDelete,
  onTogglePin,
  onRename,
  onHide,
}: {
  courseName: string;
  conversations: Conversation[];
  activeId: string | null;
  pending: boolean;
  pinnedIds: Set<string>;
  onSelect: (id: string | null) => void;
  onNew: () => void;
  onDelete: (conversation: Conversation) => void;
  onTogglePin: (conversation: Conversation) => void;
  onRename: (conversation: Conversation, title: string) => void;
  onHide: () => void;
}) {
  const [menu, setMenu] = useState<string | null>(null);
  // Dòng gần đáy cột: mở menu ngược lên để không bị khuất
  const [menuUp, setMenuUp] = useState(false);
  const [renaming, setRenaming] = useState<string | null>(null);
  const menuContainer = useMenuDismiss(menu !== null, () => setMenu(null));

  const pinned = conversations.filter(c => pinnedIds.has(c.id));
  const groups = groupConversations(conversations.filter(c => !pinnedIds.has(c.id)));

  function renderRow(conversation: Conversation) {
    const current = conversation.id === activeId;
    const isPinned = pinnedIds.has(conversation.id);
    return (
      <div key={conversation.id} className={`history-row ${current ? 'is-current' : ''}`}>
        {renaming === conversation.id ? (
          <RenameInput
            initial={conversation.title}
            onSave={title => {
              setRenaming(null);
              onRename(conversation, title);
            }}
            onCancel={() => setRenaming(null)}
          />
        ) : (
          <button
            className={`history-conversation ${current ? 'is-current' : ''}`}
            title={`${conversation.title}\n(Bấm đúp để đổi tên)`}
            aria-current={current ? 'page' : undefined}
            disabled={pending}
            onClick={() => onSelect(conversation.id)}
            onDoubleClick={() => !pending && setRenaming(conversation.id)}
          >
            {isPinned && <Pin size={12} className="history-pin-mark" aria-label="Đã ghim" />}
            {conversation.title}
          </button>
        )}
        {renaming !== conversation.id && (
          <div className="history-menu" ref={menu === conversation.id ? menuContainer : undefined}>
            <button
              className="icon-button history-menu-button"
              aria-label={`Tùy chọn cuộc trò chuyện ${conversation.title}`}
              aria-expanded={menu === conversation.id}
              disabled={pending}
              onClick={event => {
                const body = event.currentTarget.closest('.chat-history-body');
                if (body) setMenuUp(body.getBoundingClientRect().bottom - event.currentTarget.getBoundingClientRect().bottom < 150);
                setMenu(menu === conversation.id ? null : conversation.id);
              }}
            >
              <MoreHorizontal size={15} />
            </button>
            {menu === conversation.id && (
              <div className={`dropdown ${menuUp ? 'open-up' : ''}`}>
                <button onClick={() => { setMenu(null); onTogglePin(conversation); }}>
                  {isPinned ? <><PinOff size={14} /> Bỏ ghim</> : <><Pin size={14} /> Ghim lên đầu</>}
                </button>
                <button onClick={() => { setMenu(null); setRenaming(conversation.id); }}>
                  <Pencil size={14} /> Đổi tên
                </button>
                <button
                  className="danger-text"
                  onClick={() => {
                    menuContainer.current?.querySelector('button')?.focus();
                    setMenu(null);
                    onDelete(conversation);
                  }}
                >
                  <Trash2 size={14} /> Xóa
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <aside className="chat-history-panel panel" aria-label="Lịch sử chat">
      <header className="panel-heading">
        <h2>Lịch sử chat</h2>
        <button className="icon-button" onClick={onHide} aria-label="Thu gọn lịch sử chat">
          <PanelLeftClose size={17} />
        </button>
      </header>
      <div className="chat-history-body">
        <button className="button button-secondary history-new-chat" disabled={pending} onClick={onNew}>
          <Plus size={17} /> Chat mới
        </button>
        {pinned.length > 0 && (
          <section className="chat-history-group">
            <h3>Đã ghim</h3>
            {pinned.map(renderRow)}
          </section>
        )}
        {groups.map(
          (group, index) =>
            (group.items.length > 0 || (index === 0 && !activeId)) && (
              <section className="chat-history-group" key={group.label}>
                <h3>{group.label}</h3>
                {index === 0 && !activeId && (
                  <button className="history-conversation is-current" aria-current="page" disabled={pending} onClick={() => onSelect(null)}>
                    Cuộc trò chuyện mới
                  </button>
                )}
                {group.items.map(renderRow)}
              </section>
            ),
        )}
      </div>
      <footer className="chat-history-footer">Lịch sử của môn {courseName}</footer>
    </aside>
  );
}
