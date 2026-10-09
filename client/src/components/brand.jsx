import { BookOpen } from 'lucide-react';

export function Brand({ compact = false }) {
  return <span className="brand"><span className="brand-mark"><BookOpen size={22} aria-hidden="true" /></span>{!compact && <span>diwan<span className="brand-caption">Academic workspace</span></span>}</span>;
}
