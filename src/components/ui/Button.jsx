import { Link } from 'react-router-dom';

export function Button({ variant = 'secondary', size, icon: Icon, isLoading, to, children, className = '', ...props }) {
  const classes = `button button-${variant} ${size ? `button-${size}` : ''} ${className}`;
  const content = <>{Icon && <Icon size={16} aria-hidden />}{children}</>;
  if (to) return <Link to={to} className={classes} {...props}>{content}</Link>;
  return (
    <button type="button" className={classes} aria-busy={isLoading || undefined} {...props} disabled={props.disabled || isLoading}>
      {content}
    </button>
  );
}

export function IconButton({ icon: Icon, label, ...props }) {
  return <button type="button" className="icon-button" aria-label={label} title={label} {...props}><Icon size={17} aria-hidden /></button>;
}
