import { useLayoutEffect, useRef } from 'react';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { countWords } from '@/domain/validation';
import { plural } from '@/lib/format';

const growsByItself = globalThis.CSS?.supports?.('field-sizing', 'content');

/**
 * A question with its own answer box under it. Long answers make the box taller instead of scrolling inside it.
 * `inWord` is 'always', true or false, and left out where there is nothing to choose.
 */
export function QuestionField({ number, question, value, error, conflict, readOnly, onChange, onResolve, inWord, onIncludeInWord }) {
  const { key, text, type = 'textarea', options, maxWords, craLine, isOptional, guidance } = question;
  const isLong = type === 'textarea';
  const control = useRef(null);
  useLayoutEffect(() => {
    if (growsByItself || !isLong) return;
    const { style } = control.current;
    style.height = 'auto';
    style.height = `${control.current.scrollHeight + 2}px`;
  }, [value, isLong]);

  return (
    <div>
      <Field ref={control} name={key} label={`${number}. ${text}`} type={type} optional={isOptional && !readOnly} value={value} error={error}
        options={options?.map((option) => ({ value: option, label: option }))} {...(type === 'select' ? { disabled: readOnly } : { readOnly })}
        placeholder={readOnly ? 'Not answered' : type === 'select' ? 'Choose an answer' : undefined} autoComplete="off" onChange={onChange} />
      {maxWords && <WordCount words={countWords(value)} max={maxWords} craLine={craLine} />}
      {inWord === 'always' && <p className="word-choice">Always in the Word document</p>}
      {typeof inWord === 'boolean' && (
        <div className="word-choice">
          <Field type="checkbox" name={`word:${key}`} label="Include in Word document" aria-label={`Include question ${number} in the Word document`} value={inWord} onChange={onIncludeInWord} />
        </div>
      )}
      {guidance && <Guidance {...guidance} />}
      {conflict && (
        <div className="answer-conflict" role="alert">
          <p><strong>{conflict.editedBy ?? 'Someone else'} changed this answer while you were editing.</strong> Your text is not saved yet. Theirs is:</p>
          <blockquote>{conflict.answer || 'Empty'}</blockquote>
          <div>
            <Button size="small" onClick={() => onResolve(false)}>Use their answer</Button>
            <Button size="small" onClick={() => onResolve(true)}>Replace it with mine</Button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Counts while someone types. Only a change of the message is read out, not every word. */
function WordCount({ words, max, craLine }) {
  const left = max - words;
  const [tone, message] = left < 0 ? ['is-over', `${plural(-left, 'word')} over the limit`]
    : left === 0 ? ['is-near', 'Word limit reached'] : left <= max * 0.1 ? ['is-near', 'Close to the limit'] : ['', ''];
  return (
    <div className={`word-count ${tone}`}>
      {craLine && <span>CRA Line {craLine}</span>}
      <strong role="status">{message}</strong>
      <span>{words.toLocaleString('en-CA')} / {max.toLocaleString('en-CA')} words</span>
    </div>
  );
}

function Guidance({ title, text, examplesTitle, examples, note }) {
  return (
    <div className="guidance">
      <p><strong>{title}</strong></p>
      <p>{text}</p>
      <p><strong>{examplesTitle}</strong></p>
      <ul>{examples.map((example) => <li key={example}>{example}</li>)}</ul>
      <p>{note}</p>
    </div>
  );
}
