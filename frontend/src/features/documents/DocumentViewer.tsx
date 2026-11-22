import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ChevronLeft, ChevronRight, FileText, LoaderCircle, X, Quote, ZoomIn, ZoomOut } from 'lucide-react';
import type { getDocument, PDFDocumentProxy } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { Citation, SourceDocument } from '../../lib/domain';
import { api } from '../../lib/api';

export function DocumentViewer({
  source,
  citation,
  onBackToSources,
  onClose,
}: {
  source: SourceDocument | undefined;
  citation: Citation;
  onBackToSources?: () => void;
  onClose: () => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [page, setPage] = useState(1);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [zoom, setZoom] = useState(1);

  // Tải tệp PDF từ máy chủ
  useEffect(() => {
    setError('');
    setLoading(true);
    setPdf(null);
    setPage(1);
    let stopped = false;
    let task: ReturnType<typeof getDocument> | undefined;

    async function load() {
      if (!source) throw new Error('Nguồn này đã bị xóa. Đoạn trích lịch sử vẫn được giữ để bạn tham khảo.');
      if (!source.name.toLowerCase().endsWith('.pdf')) {
        throw new Error('Chỉ xem trước được tệp PDF. Nội dung tệp này vẫn được dùng để trả lời câu hỏi.');
      }
      const bytes = await api.downloadFileBlob(source.documentId).then(b => b.arrayBuffer());
      if (stopped) return;
      const { getDocument, GlobalWorkerOptions } = await import('pdfjs-dist');
      if (stopped) return;
      GlobalWorkerOptions.workerSrc = workerUrl;
      task = getDocument({ data: bytes });
      const loaded = await task.promise;
      if (stopped) return;
      setPdf(loaded);
      setLoading(false);
    }

    load().catch(e => {
      if (!stopped) {
        setError(e instanceof Error ? e.message : 'Không thể mở PDF.');
        setLoading(false);
      }
    });
    return () => {
      stopped = true;
      void task?.destroy();
    };
  }, [source?.id]);

  // Vẽ trang hiện tại lên canvas
  useEffect(() => {
    if (!pdf) return;
    let stopped = false;
    let renderTask: ReturnType<Awaited<ReturnType<PDFDocumentProxy['getPage']>>['render']> | undefined;
    pdf
      .getPage(Math.min(page, pdf.numPages))
      .then(p => {
        if (stopped || !canvas.current) return;
        // Vẽ theo mật độ điểm ảnh của màn hình để chữ không bị mờ
        const dpr = Math.max(1, window.devicePixelRatio || 1);
        const viewport = p.getViewport({ scale: 1.3 * zoom * dpr });
        const target = canvas.current;
        target.width = viewport.width;
        target.height = viewport.height;
        renderTask = p.render({ canvas: target, viewport });
        return renderTask.promise;
      })
      .catch(e => {
        if (!stopped && e?.name !== 'RenderingCancelledException') setError('Không thể hiển thị trang này.');
      });
    return () => {
      stopped = true;
      renderTask?.cancel();
    };
  }, [pdf, page, zoom]);

  return (
    <aside className="viewer-panel panel">
      <header className="panel-heading">
        <div className="viewer-heading-left">
          {onBackToSources && (
            <button className="viewer-back-button" onClick={onBackToSources} aria-label="Về danh sách nguồn" title="Về danh sách nguồn">
              <ArrowLeft size={16} />
              <span>Nguồn</span>
            </button>
          )}
          <h2>Xem nguồn</h2>
        </div>
        <button className="icon-button" onClick={onClose} aria-label="Đóng phần xem nguồn">
          <X size={18} />
        </button>
      </header>
      <div className="viewer-body">
        <div className="viewer-file">
          <span className="file-badge"><FileText size={21} /></span>
          <div>
            <strong>{citation.filename}</strong>
            <small>Tài liệu của môn học</small>
          </div>
        </div>
        {citation.excerpt && (
          <div className="citation-excerpt">
            <Quote size={16} />
            <blockquote>{citation.excerpt}</blockquote>
            <span>Trích dẫn</span>
          </div>
        )}
        {loading && (
          <div className="viewer-status">
            <LoaderCircle className="spin" size={22} />
            <p>Đang mở tài liệu…</p>
          </div>
        )}
        {error && <p className="viewer-error" role="alert">{error}</p>}
        {pdf && !error && (
          <>
            <div className="pdf-toolbar">
              <div className="pdf-zoom-controls">
                <button
                  className="icon-button"
                  aria-label="Thu nhỏ trang"
                  title="Thu nhỏ"
                  disabled={zoom <= 0.75}
                  onClick={() => setZoom(z => Math.max(0.75, Math.round((z - 0.25) * 100) / 100))}
                >
                  <ZoomOut size={15} />
                </button>
                <button className="pdf-zoom-reset" title="Đặt lại thu phóng" onClick={() => setZoom(1)}>
                  {Math.round(zoom * 100)}%
                </button>
                <button
                  className="icon-button"
                  aria-label="Phóng to trang"
                  title="Phóng to"
                  disabled={zoom >= 2}
                  onClick={() => setZoom(z => Math.min(2, Math.round((z + 0.25) * 100) / 100))}
                >
                  <ZoomIn size={15} />
                </button>
              </div>
              <div>
                <button className="icon-button" aria-label="Trang trước" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                  <ChevronLeft size={16} />
                </button>
                <span>{Math.min(page, pdf.numPages)} / {pdf.numPages}</span>
                <button className="icon-button" aria-label="Trang sau" disabled={page >= pdf.numPages} onClick={() => setPage(page + 1)}>
                  <ChevronRight size={16} />
                </button>
              </div>
            </div>
            <div className="pdf-page">
              <canvas ref={canvas} style={{ width: `${Math.round(zoom * 100)}%` }} aria-label={`Nội dung trang ${page} của ${citation.filename}`} />
            </div>
          </>
        )}
      </div>
    </aside>
  );
}
