import { STAGE_BY_KEY } from '@/config';

/** One stage's documentation: reviewed, uploaded and sent back, as parts of the whole. */
export function StageMeter({ counts }) {
  const part = (value) => ({ flexGrow: value });
  return (
    <span className="stage-meter" aria-hidden>
      {counts.reviewed > 0 && <i className="is-reviewed" style={part(counts.reviewed)} />}
      {counts.uploaded > 0 && <i className="is-uploaded" style={part(counts.uploaded)} />}
      {counts.revisionRequired > 0 && <i className="is-revision" style={part(counts.revisionRequired)} />}
      {counts.pending > 0 && <i style={part(counts.pending)} />}
    </span>
  );
}

export function describeCounts({ reviewed, uploaded, revisionRequired, total }, restrictedCount = 0) {
  if (!total) return restrictedCount ? 'Restricted' : 'Not applicable';
  return [`${reviewed} of ${total} reviewed`, uploaded && `${uploaded} to review`, revisionRequired && `${revisionRequired} to revise`].filter(Boolean).join(', ');
}

/** The five stages side by side, small enough for a card or a table row. */
export function StageProgress({ stages }) {
  const text = stages.map((stage) => `${STAGE_BY_KEY[stage.key].label}: ${describeCounts(stage.counts, stage.restrictedCount)}`).join('\n');
  return <span className="stage-progress" role="img" aria-label={text} title={text}>{stages.map((stage) => <StageMeter key={stage.id} counts={stage.counts} />)}</span>;
}

export function StageLegend() {
  return (
    <ul className="stage-legend" aria-label="Colour key">
      <li><i className="is-reviewed" />Reviewed</li><li><i className="is-uploaded" />Uploaded</li><li><i className="is-revision" />Revision Required</li><li><i />Pending</li>
    </ul>
  );
}
