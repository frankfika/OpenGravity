import { useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { categories, expired, useDiscovery } from '../features/home/discovery';

export function DiscoveryNav({ aiCourses, onAssistant }: { aiCourses: boolean; onAssistant?: () => void }) {
  const [open, setOpen] = useState(false);
  const { entries } = useDiscovery();
  const now = Date.now();
  const published = new Set(entries.filter((entry) => !expired(entry, now)).map((entry) => entry.kind));
  const location = useLocation();
  const root = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  useEffect(() => setOpen(false), [location]);
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);
  return (
    <nav className="og-nav" aria-label="发现导航">
      <NavLink to="/" end>
        发现
      </NavLink>
      <NavLink to="/courses">课程</NavLink>
      <NavLink to="/hackathons">黑客松</NavLink>
      <NavLink to="/create">创作</NavLink>
      <div
        className="relative"
        ref={root}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            setOpen(false);
            toggle.current?.focus();
          }
        }}
      >
        <button ref={toggle} aria-expanded={open} onClick={() => setOpen(!open)}>
          更多 <ChevronDown size={14} />
        </button>
        {open && (
          <div className="og-menu" onClick={() => setOpen(false)}>
            <Link className="md:hidden" to="/courses">
              课程
            </Link>
            <Link className="md:hidden" to="/hackathons">
              黑客松
            </Link>
            <Link className="md:hidden" to="/create">
              创作
            </Link>
            <Link to="/degrees">学习路径</Link>
            {aiCourses && <Link to="/ai-courses">AI 私教课</Link>}
            {!published.has('mentor') && <Link to="/instructors">讲师</Link>}
            {Object.entries(categories).map(([kind, label]) =>
              kind === 'event' || published.has(kind as keyof typeof categories) ? (
                <Link key={kind} to={'/discover/' + kind}>
                  {label}
                </Link>
              ) : null,
            )}
            {onAssistant && <button onClick={onAssistant}>AI 助手</button>}
          </div>
        )}
      </div>
    </nav>
  );
}
