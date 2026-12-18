import { useId, useState } from 'react';
import { Eye, EyeOff, Search } from 'lucide-react';
import { IconButton } from './Button';

/**
 * One labelled control. `type` is an input type, or 'select', 'textarea' or 'checkbox'.
 * `action` is an optional {label, onClick} shown as a button under the control.
 */
export function Field({ label, type = 'text', options, hint, error, value, onChange, optional, placeholder, action, ...props }) {
  const id = useId();
  const [isRevealed, setIsRevealed] = useState(false);
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  const shared = { id, 'aria-invalid': Boolean(error) || undefined, 'aria-describedby': describedBy, ...props };

  if (type === 'checkbox') {
    return (
      <label className="check-field" htmlFor={id}>
        <input {...shared} type="checkbox" checked={Boolean(value)} onChange={(event) => onChange(event.target.checked)} />
        <span>{label}{hint && <small id={`${id}-hint`}>{hint}</small>}</span>
      </label>
    );
  }
  const control = { ...shared, className: 'input', value: value ?? '', onChange: (event) => onChange(event.target.value) };
  const renderControl = () => {
    if (type === 'select') {
      return (
        <select {...control}>
          {placeholder && <option value="">{placeholder}</option>}
          {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
      );
    }
    if (type === 'textarea') return <textarea rows={3} placeholder={placeholder} {...control} />;
    if (type === 'password') {
      return (
        <div className="input-wrap">
          <input type={isRevealed ? 'text' : 'password'} placeholder={placeholder} {...control} />
          <IconButton icon={isRevealed ? EyeOff : Eye} label={isRevealed ? 'Hide password' : 'Show password'} aria-pressed={isRevealed} onClick={() => setIsRevealed(!isRevealed)} />
        </div>
      );
    }
    return <input type={type} placeholder={placeholder} {...control} />;
  };
  return (
    <div className="field">
      <label htmlFor={id}>{label}{optional && <span className="optional"> (optional)</span>}</label>
      {renderControl()}
      {error ? <p className="field-error" id={`${id}-error`}>{error}</p> : hint && <p className="field-hint" id={`${id}-hint`}>{hint}</p>}
      {action && <button type="button" className="text-button field-action" onClick={action.onClick}>{action.label}</button>}
    </div>
  );
}

export function FilterSelect({ label, value, onChange, options, allLabel }) {
  return (
    <select className="input filter-select" aria-label={label} value={value ?? ''} onChange={(event) => onChange(event.target.value)}>
      <option value="">{allLabel}</option>
      {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
    </select>
  );
}

export function FilterInput({ label, placeholder, value, onChange }) {
  return (
    <div className="search-input">
      <Search size={16} aria-hidden />
      <input type="search" className="input" aria-label={label} placeholder={placeholder} value={value ?? ''} onChange={(event) => onChange(event.target.value)} />
    </div>
  );
}
