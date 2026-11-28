import { useRef, useState } from 'react';
import { Plus, FileText, UploadCloud, Search, X, MoreHorizontal, RefreshCw, Trash2, CircleAlert, Check, LoaderCircle, PanelRightClose } from 'lucide-react';
import { useMenuDismiss } from '../../components/use-menu-dismiss';
import { ACCEPTED_FILE_LABEL, ACCEPTED_FILE_TYPES, MAX_FILE_MB, type SourceDocument } from '../../lib/domain';

export function SourceList({
  documents,
  selected,
  onSelect,
  onUpload,
  onView,
  onDelete,
  onRetry,
  onHide,
}: {
  documents: SourceDocument[];
  selected: Set<string>;
  onSelect: (ids: Set<string>) => void;
  onUpload: (files: File[]) => void;
  onView: (source: SourceDocument) => void;
  onDelete: (source: SourceDocument) => void;
  onRetry: (source: SourceDocument) => void;
  onHide: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [dragging, setDragging] = useState(false);
  const [menu, setMenu] = useState<string | null>(null);
  const menuContainer = useMenuDismiss(menu !== null, () => setMenu(null));
  const filtered = documents.filter(doc => doc.name.toLocaleLowerCase('vi').includes(query.trim().toLocaleLowerCase('vi')));
  const ready = documents.filter(doc => doc.status === 'ready');
  const all = ready.length > 0 && ready.every(doc => selected.has(doc.id));

  function toggle(doc: SourceDocument) {
    const next = new Set(selected);
    if (next.has(doc.id)) next.delete(doc.id);
    else next.add(doc.id);
    onSelect(next);
  }

  return (
    <aside className="sources-panel panel">
      <header className="panel-heading">
        <h2>Nguồn</h2>
        <button className="icon-button" onClick={onHide} aria-label="Thu gọn danh sách nguồn">
          <PanelRightClose size={17} />
        </button>
      </header>
      <div className="sources-body">
        <input
          ref={input}
          type="file"
          multiple
          accept={ACCEPTED_FILE_TYPES}
          className="visually-hidden"
          aria-label={`Chọn tài liệu ${ACCEPTED_FILE_LABEL}`}
          onChange={e => {
            onUpload(Array.from(e.target.files || []));
            e.target.value = '';
          }}
        />
        <button className="button button-secondary add-source" onClick={() => input.current?.click()}>
          <Plus size={17} /> Thêm tài liệu
        </button>
        <div
          className={`source-dropzone ${dragging ? 'is-dragging' : ''}`}
          onDragOver={e => {
            e.preventDefault();
            if (e.dataTransfer.types.includes('Files')) {
              e.dataTransfer.dropEffect = 'copy';
              setDragging(true);
            }
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={e => {
            e.preventDefault();
            setDragging(false);
            onUpload(Array.from(e.dataTransfer.files));
          }}
        >
          <UploadCloud size={21} />
          <span>{dragging ? 'Thả để thêm tài liệu' : 'Kéo thả tài liệu vào đây'}</span>
          <small>{ACCEPTED_FILE_LABEL}, tối đa {MAX_FILE_MB} MB</small>
        </div>

        {documents.length > 0 && (
          <>
            <label className="source-search">
              <Search size={15} />
              <input aria-label="Tìm tài liệu" placeholder="Tìm tài liệu…" value={query} onChange={e => setQuery(e.target.value)} />
              {query && (
                <button className="icon-button" aria-label="Xóa tìm tài liệu" onClick={() => setQuery('')}>
                  <X size={14} />
                </button>
              )}
            </label>
            <div className="source-select-all">
              <label>
                <input
                  type="checkbox"
                  aria-label="Chọn tất cả nguồn sẵn sàng"
                  checked={all}
                  disabled={!ready.length}
                  onChange={() => onSelect(all ? new Set() : new Set(ready.map(doc => doc.id)))}
                />
                Chọn tất cả nguồn sẵn sàng
              </label>
              <span>{ready.length}</span>
            </div>
          </>
        )}

        {documents.length === 0 && (
          <div className="source-empty">
            <p>Chưa có tài liệu</p>
            <small>Tài liệu được thêm sẽ xuất hiện ở đây.</small>
          </div>
        )}

        <ul className="source-list">
          {filtered.map(doc => (
            <li
              key={doc.id}
              data-status={doc.status}
              aria-busy={doc.status === 'processing'}
              className={`source-row ${selected.has(doc.id) ? 'source-selected' : ''}`}
            >
              <label className="source-checkbox">
                <input
                  type="checkbox"
                  aria-label={`Chọn ${doc.name}`}
                  checked={selected.has(doc.id) && doc.status === 'ready'}
                  disabled={doc.status !== 'ready'}
                  onChange={() => toggle(doc)}
                />
              </label>
              <FileText className="source-file-icon" size={18} />
              <button
                className="source-name"
                title={doc.name}
                disabled={doc.uploading}
                onClick={() => {
                  if (!doc.uploading) onView(doc);
                }}
              >
                <strong>{doc.name}</strong>
                <span>
                  {doc.status === 'processing' ? (
                    <LoaderCircle size={11} className="spin" />
                  ) : doc.status === 'failed' ? (
                    <CircleAlert size={11} />
                  ) : (
                    <Check size={11} />
                  )}{' '}
                  {doc.statusText}
                </span>
              </button>
              {!doc.uploading && (
                <div className="source-menu" ref={menu === doc.id ? menuContainer : undefined}>
                  <button
                    className="icon-button"
                    aria-label={`Tùy chọn tài liệu ${doc.name}`}
                    aria-expanded={menu === doc.id}
                    onClick={() => setMenu(menu === doc.id ? null : doc.id)}
                  >
                    <MoreHorizontal size={17} />
                  </button>
                  {menu === doc.id && (
                    <div className="dropdown">
                      <button onClick={() => { setMenu(null); onView(doc); }}>
                        <FileText size={14} /> Xem tài liệu
                      </button>
                      {doc.status === 'failed' && (
                        <button onClick={() => { setMenu(null); onRetry(doc); }}>
                          <RefreshCw size={14} /> Chuẩn bị lại
                        </button>
                      )}
                      <button
                        className="danger-text"
                        onClick={() => {
                          // Trả focus về nút menu trước khi mở hộp thoại xác nhận
                          menuContainer.current?.querySelector('button')?.focus();
                          setMenu(null);
                          onDelete(doc);
                        }}
                      >
                        <Trash2 size={14} /> Xóa nguồn
                      </button>
                    </div>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
        {documents.length > 0 && filtered.length === 0 && (
          <div className="source-empty" role="status">
            <p>Không tìm thấy tài liệu</p>
            <small>Thử tên khác hoặc xóa tìm kiếm.</small>
          </div>
        )}
      </div>
      <footer className="sources-footer">
        {documents.length ? (
          <>
            <span className="status-dot" /> {selected.size} nguồn đang được chọn
          </>
        ) : (
          'Chưa có tài liệu nào'
        )}
      </footer>
    </aside>
  );
}
