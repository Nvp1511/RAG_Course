import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, FileText, LoaderCircle, X, Quote } from 'lucide-react';
import type { getDocument, PDFDocumentProxy } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { Citation, SourceDocument } from '../../lib/demo-domain';
import { api } from '../../lib/api';

export function DocumentViewer({ source, citation, file, onClose }: { source: SourceDocument | undefined; citation: Citation; file?: File; onClose: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [page, setPage] = useState(citation.page);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    setError(''); setLoading(true); setPdf(null); setPage(citation.page);
    let stopped = false; let task: ReturnType<typeof getDocument> | undefined;
    async function load() {
      if (!source) throw new Error('Nguồn này đã bị xóa. Đoạn trích lịch sử vẫn được giữ để bạn tham khảo.');
      if (!source.fixture && !file && !source.documentId) throw new Error('Tệp cục bộ không còn trong phiên. Vui lòng thêm lại tài liệu.');
      if (source.name.toLowerCase().endsWith('.docx')) throw new Error('Bản demo chưa có trình đọc DOCX. Cần backend chuyển sang PDF để xem và trích dẫn theo trang.');
      const bytes = source.fixture
        ? await fetch(new URL(`fixtures/${source.fixture}.pdf`, document.baseURI)).then(r => { if (!r.ok) throw new Error('Không tải được tài liệu mẫu.'); return r.arrayBuffer(); })
        : source.documentId
        ? await api.downloadFileBlob(source.documentId).then(b => b.arrayBuffer())
        : await file!.arrayBuffer();
      if (stopped) return;
      const { getDocument, GlobalWorkerOptions } = await import('pdfjs-dist');
      if (stopped) return;
      GlobalWorkerOptions.workerSrc = workerUrl;
      task = getDocument({ data: bytes });
      const loaded = await task.promise;
      if (stopped) return;
      setPdf(loaded); setLoading(false);
    }
    load().catch(e => { if (!stopped) { setError(e instanceof Error ? e.message : 'Không thể mở PDF.'); setLoading(false); } });
    return () => { stopped = true; void task?.destroy(); };
  }, [source?.id, citation.page, file]);
  useEffect(() => {
    if (!pdf) return;
    let stopped = false; let renderTask: ReturnType<Awaited<ReturnType<PDFDocumentProxy['getPage']>>['render']> | undefined;
    pdf.getPage(Math.min(page, pdf.numPages)).then(p => {
      if (stopped || !canvas.current) return;
      const viewport = p.getViewport({ scale: 1.3 }); const target = canvas.current;
      target.width = viewport.width; target.height = viewport.height;
      renderTask = p.render({ canvas: target, viewport });
      return renderTask.promise;
    }).catch(e => { if (!stopped && e?.name !== 'RenderingCancelledException') setError('Không thể hiển thị trang này.'); });
    return () => { stopped = true; renderTask?.cancel(); };
  }, [pdf, page]);
  return <aside className="viewer-panel panel"><header className="panel-heading"><h2>Xem nguồn</h2><button className="icon-button" onClick={onClose} aria-label="Đóng phần xem nguồn"><X size={18} /></button></header><div className="viewer-body"><div className="viewer-file"><span className="file-badge"><FileText size={21} /></span><div><strong>{citation.filename}</strong><small>{source?.fixture ? 'Tài liệu học tập mẫu' : 'Tài liệu cục bộ'}</small></div></div>{citation.excerpt && <div className="citation-excerpt"><Quote size={16} /><blockquote>{citation.excerpt}</blockquote><span>Trích dẫn · Trang {citation.page}</span></div>}
    {loading && <div className="viewer-status"><LoaderCircle className="spin" size={22} /><p>Đang mở tài liệu…</p></div>}{error && <p className="viewer-error" role="alert">{error}</p>}
    {pdf && !error && <><div className="pdf-toolbar"><span>{pdf.numPages} trang</span><div><button className="icon-button" aria-label="Trang trước" disabled={page <= 1} onClick={() => setPage(page - 1)}><ChevronLeft size={16} /></button><span>{Math.min(page, pdf.numPages)} / {pdf.numPages}</span><button className="icon-button" aria-label="Trang sau" disabled={page >= pdf.numPages} onClick={() => setPage(page + 1)}><ChevronRight size={16} /></button></div></div><div className="pdf-page"><canvas ref={canvas} aria-label={`Nội dung trang ${page} của ${citation.filename}`} /></div><p className="pdf-caption">{source?.fixture ? 'Nội dung mẫu được đóng gói cùng ứng dụng.' : 'Tệp chỉ được mở trên thiết bị của bạn.'}</p></>}
    </div></aside>;
}
