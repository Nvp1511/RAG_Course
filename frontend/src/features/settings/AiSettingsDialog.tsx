import { useState, type FormEvent } from 'react';
import { CheckCircle2, Eye, EyeOff, LoaderCircle } from 'lucide-react';
import { Modal } from '../../components/Modal';
import { api } from '../../lib/api';
import { maskApiKey, pickAnswerModels, validateGeminiKey, type AiModelOption, type AiSettings } from '../../lib/domain';

/**
 * Người dùng nhập key Gemini của riêng mình rồi chọn model trả lời.
 * Danh sách model lấy trực tiếp từ Google bằng chính key đó (đồng thời kiểm tra key).
 */
export function AiSettingsDialog({
  current,
  onSave,
  onClose,
}: {
  current: AiSettings | null;
  onSave: (settings: AiSettings | null) => void;
  onClose: () => void;
}) {
  const [apiKey, setApiKey] = useState(current?.apiKey || '');
  const [model, setModel] = useState(current?.model || '');
  const [visible, setVisible] = useState(false);
  const [models, setModels] = useState<AiModelOption[] | null>(null);
  const [checkedKey, setCheckedKey] = useState('');
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState('');

  const keyChangedSinceCheck = apiKey.trim() !== checkedKey;
  // Model đã lưu trước đó vẫn hiện trong danh sách dù chưa kiểm tra lại key
  const options: AiModelOption[] = models
    ? models
    : current?.model
      ? [{ id: current.model, label: current.model }]
      : [];

  async function checkKey() {
    const formatError = validateGeminiKey(apiKey);
    if (formatError) return setError(formatError);
    setChecking(true);
    setError('');
    try {
      const found = pickAnswerModels(await api.listGeminiModels(apiKey));
      if (!found.length) {
        setModels([]);
        setError('Key hợp lệ nhưng không có model Gemini nào dùng để trả lời được.');
      } else {
        setModels(found);
        // Model đang chọn không còn trong danh sách của key này -> về mặc định
        if (model && !found.some(m => m.id === model)) setModel('');
      }
      setCheckedKey(apiKey.trim());
    } catch (err) {
      setModels(null);
      setCheckedKey('');
      setError(err instanceof Error ? err.message : 'Không kiểm tra được key.');
    } finally {
      setChecking(false);
    }
  }

  function save(event: FormEvent) {
    event.preventDefault();
    if (!apiKey.trim()) {
      onSave(null);
      return;
    }
    const formatError = validateGeminiKey(apiKey);
    if (formatError) return setError(formatError);
    onSave({ apiKey: apiKey.trim(), model });
  }

  return (
    <Modal title="Cài đặt AI" onClose={onClose}>
      <form className="modal-form ai-settings" onSubmit={save}>
        <p className="muted">
          Dùng API key Gemini của riêng bạn để có hạn mức riêng và tự chọn model trả lời. Key chỉ được lưu trên thiết bị này.
        </p>

        <div className="ai-provider">
          <span>Nhà cung cấp</span>
          <strong>Google Gemini</strong>
        </div>

        <label>
          API key của bạn
          <div className="ai-key-row">
            <div className="password-input">
              <input
                type={visible ? 'text' : 'password'}
                autoComplete="off"
                spellCheck={false}
                value={apiKey}
                onChange={e => {
                  setApiKey(e.target.value);
                  setError('');
                }}
                placeholder={current ? maskApiKey(current.apiKey) : 'AIza…'}
              />
              <button type="button" className="icon-button" aria-label={visible ? 'Ẩn key' : 'Hiện key'} onClick={() => setVisible(!visible)}>
                {visible ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
            <button type="button" className="button button-secondary" disabled={checking || !apiKey.trim()} onClick={checkKey}>
              {checking ? <LoaderCircle size={16} className="spin" /> : null} Kiểm tra
            </button>
          </div>
          <small className="field-hint">
            Lấy key miễn phí tại aistudio.google.com (mục "Get API key"). Bấm Kiểm tra để xem các model key này dùng được.
          </small>
        </label>

        {models && !keyChangedSinceCheck && models.length > 0 && (
          <p className="ai-check-ok" role="status">
            <CheckCircle2 size={16} /> Key hợp lệ · tìm thấy {models.length} model
          </p>
        )}

        <label>
          Model trả lời
          <select value={model} onChange={e => setModel(e.target.value)} disabled={!options.length}>
            <option value="">Mặc định của hệ thống</option>
            {options.map(option => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </select>
          <small className="field-hint">
            {options.length ? 'Chỉ đổi model trả lời câu hỏi. Model dùng để chuẩn bị tài liệu giữ nguyên.' : 'Bấm Kiểm tra key để tải danh sách model.'}
          </small>
        </label>

        {error && <p className="form-error" role="alert">{error}</p>}

        <div className="modal-actions ai-actions">
          {current && (
            <button type="button" className="button button-secondary danger-text" onClick={() => onSave(null)}>
              Xóa key
            </button>
          )}
          <button type="button" className="button button-secondary" onClick={onClose}>Hủy</button>
          <button className="button button-primary">Lưu</button>
        </div>
      </form>
    </Modal>
  );
}
