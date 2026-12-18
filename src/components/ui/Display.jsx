import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { env } from '@/config';
import { initials } from '@/lib/format';

/** `status` is an entry from a config status list: {label, tone}. */
export function StatusBadge({ status, children }) {
  return <span className={`badge badge-${status.tone}`}>{status.label}{children}</span>;
}

export function Avatar({ user, size = 'medium' }) {
  return <span className={`avatar avatar-${size}`} title={user?.name ?? 'Removed'} aria-hidden>{user ? initials(user.name) : '?'}</span>;
}

export function Person({ user, detail }) {
  return (
    <span className="person">
      <Avatar user={user} />
      <span><strong>{user?.name ?? 'Removed person'}</strong>{detail && <small>{detail}</small>}</span>
    </span>
  );
}

export function AvatarStack({ users, max = 3 }) {
  const extra = users.length - max;
  return (
    <span className="avatar-stack" role="img" aria-label={`Assigned: ${users.map((user) => user?.name).join(', ') || 'nobody yet'}`}>
      {users.slice(0, max).map((user, index) => <Avatar key={user?.id ?? index} user={user} size="small" />)}
      {extra > 0 && <span className="avatar avatar-small" aria-hidden>+{extra}</span>}
    </span>
  );
}

/** Documentation progress. `counts` comes from domain/workflow countRequirements. */
export function Progress({ counts }) {
  return (
    <span className="progress">
      <span>{counts.reviewed} of {counts.total} reviewed</span>
      <span className="progress-track" aria-hidden><i style={{ width: `${counts.percent}%` }} /></span>
    </span>
  );
}

export function Tabs({ label, tabs, active, onChange }) {
  return (
    <nav className="tabs" aria-label={label}>
      {tabs.map((tab) => (
        <button key={tab.id} type="button" aria-current={tab.id === active ? 'page' : undefined} onClick={() => onChange(tab.id)}>{tab.label}</button>
      ))}
    </nav>
  );
}

/** `aside` sits beside the title: a project ID or a status. */
export function PageHeader({ title, aside, description, back, actions }) {
  useEffect(() => { document.title = `${title} | ${env.appName}`; }, [title]);
  return (
    <header className="page-header">
      <div>
        {back && <Link className="back-link" to={back.to}><ArrowLeft size={14} aria-hidden />{back.label}</Link>}
        <div className="page-title"><h1>{title}</h1>{aside}</div>
        {description && <p className="page-description">{description}</p>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </header>
  );
}

const inline = (text) => text.split(/(\*\*[^*]+\*\*|\*[^*\s][^*]*\*)/).map((part, index) => {
  if (part.startsWith('**') && part.length > 4) return <strong key={index}>{part.slice(2, -2)}</strong>;
  if (part.startsWith('*') && part.length > 2) return <em key={index}>{part.slice(1, -1)}</em>;
  return part;
});

/** Renders **bold**, *italic* and "- " lists as React elements. Never as HTML, so notes cannot inject markup. */
export function FormattedText({ text }) {
  const blocks = [];
  text.split('\n').forEach((line) => {
    const isItem = /^- /.test(line);
    const last = blocks.at(-1);
    if (isItem && last?.isList) last.lines.push(line.slice(2));
    else if (line.trim()) blocks.push({ isList: isItem, lines: [isItem ? line.slice(2) : line] });
  });
  return (
    <div className="formatted">
      {blocks.map(({ isList, lines }, index) => (isList
        ? <ul key={index}>{lines.map((line, n) => <li key={n}>{inline(line)}</li>)}</ul>
        : <p key={index}>{inline(lines[0])}</p>))}
    </div>
  );
}
