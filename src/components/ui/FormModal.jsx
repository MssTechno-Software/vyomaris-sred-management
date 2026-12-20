import { useState } from 'react';
import { useServiceAction } from '@/hooks/useService';
import { Button } from './Button';
import { Field } from './Field';
import { Modal } from './Modal';

/**
 * A form in a dialog. Field errors come back from the service, so checks made here and in the database look the same.
 * @param {object} props
 * @param {(values: object) => Promise<object>} props.action a service call that resolves to an envelope
 * @param {({heading:string}|{name:string,label:string,type?:string,options?:any,placeholder?:any,resets?:string[],half?:boolean,action?:Function}|false)[]} props.fields
 *   `options` and `placeholder` may be functions of the current values; `resets` clears dependent fields on change;
 *   `action(values, setValue)` returns {label, onClick} for a button under the control, or nothing;
 *   `{heading}` starts a new section; falsy entries are skipped
 */
export function FormModal({ title, description, size, fields, initialValues = {}, submitLabel, action, onSuccess, onClose }) {
  const [values, setValues] = useState(initialValues);
  const [error, setError] = useState(null);
  const { run, isPending } = useServiceAction(action, { toastErrors: false });

  const change = (field, value) => {
    setValues((current) => ({
      ...current, [field.name]: value, ...Object.fromEntries((field.resets ?? []).map((name) => [name, ''])),
    }));
    setError((current) => {
      if (!current?.fields?.[field.name]) return current;
      const fields = { ...current.fields, [field.name]: undefined };
      return Object.values(fields).some(Boolean) ? { ...current, fields } : null;
    });
  };
  const resolve = (setting) => (typeof setting === 'function' ? setting(values) : setting);
  const submit = async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const result = await run(values);
    if (result.ok) {
      onClose();
      onSuccess?.(result.data);
      return;
    }
    setError(result.error);
    requestAnimationFrame(() => form.querySelector('[aria-invalid="true"]')?.focus());
  };

  return (
    <Modal title={title} description={description} size={size} onClose={onClose}>
      <form onSubmit={submit} noValidate>
        <div className="modal-body form-grid">
          {error && !Object.values(error.fields ?? {}).some(Boolean) && <p className="form-error" role="alert">{error.message}</p>}
          {fields.filter(Boolean).map(({ name, heading, options, placeholder, resets, half, action: fieldAction, ...field }) => (heading
            ? <h3 key={heading} className="form-heading">{heading}</h3>
            : (
              <div key={name} className={half ? 'form-half' : 'form-full'}>
                <Field {...field} name={name} options={resolve(options)} placeholder={resolve(placeholder)}
                  action={fieldAction?.(values, (value) => change({ name, resets }, value))}
                  value={values[name]} error={error?.fields?.[name]} onChange={(value) => change({ name, resets }, value)} />
              </div>
            )))}
        </div>
        <footer className="modal-footer">
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" type="submit" isLoading={isPending}>{isPending ? 'Saving…' : submitLabel}</Button>
        </footer>
      </form>
    </Modal>
  );
}
