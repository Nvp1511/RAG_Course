import { BookOpen } from 'lucide-react';
export function Brand({ small = false }: { small?: boolean }) {
  return <span className={`brand ${small ? 'brand-small' : ''}`}><span className="brand-mark"><BookOpen size={small ? 19 : 24} strokeWidth={1.7} aria-hidden="true" /></span><span>RAG<span className="brand-light">Course</span></span></span>;
}
