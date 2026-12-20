/** Rules that need no data: the stages, how statuses roll up, and what Item 1 needs. */
import { describe, expect, it } from 'vitest';
import { DOCUMENTATION_STAGES, DOCUMENT_STATUS, REQUIREMENT_STATUS } from '@/config';
import { countRequirements, missingClientInformation, requirementStatus } from '@/domain/workflow';

describe('original requirements', () => {
  it('has the five stages, in order, with their full names', () => {
    expect(DOCUMENTATION_STAGES.map((stage) => stage.label)).toEqual([
      'Client Onboarding', 'Business Analysis (BA) and Planning', 'Technical Architecture and Design',
      'Application Development', 'Deployment and Project Closure',
    ]);
  });
  it('keeps the item numbers, without items 5, 7 and 11', () => {
    expect(DOCUMENTATION_STAGES.map((stage) => stage.items.map((item) => item.number))).toEqual([[1, 2, 3], [4], [6], [8, 9], [10]]);
  });
  it('uses the five documentation statuses', () => {
    expect(Object.values(REQUIREMENT_STATUS)).toEqual(['pending', 'uploaded', 'reviewed', 'revisionRequired', 'notApplicable']);
  });
});

describe('statuses', () => {
  it('rolls documents up and leaves Not Applicable out of the total', () => {
    const reviewed = { status: DOCUMENT_STATUS.REVIEWED };
    expect(requirementStatus({}, [])).toBe('pending');
    expect(requirementStatus({}, [reviewed, { status: DOCUMENT_STATUS.UPLOADED }])).toBe('uploaded');
    expect(requirementStatus({}, [reviewed, { status: DOCUMENT_STATUS.REVISION_REQUIRED }])).toBe('revisionRequired');
    expect(countRequirements([{ status: 'reviewed' }, { status: 'notApplicable' }])).toMatchObject({ total: 1, percent: 100 });
  });
  it('completes Item 1 once the required details are filled, without a file', () => {
    const client = { name: 'A', businessNumber: '1', contactName: 'B', contactEmail: 'b@a.test', contactPhone: '2' };
    const year = { label: 'FY 2026', startDate: '2026-01-01', endDate: '2026-12-31' };
    expect(missingClientInformation(client, year)).toEqual([]);
    expect(missingClientInformation({ ...client, businessNumber: '', contactPhone: '' }, year)).toEqual(['businessNumber', 'contactPhone']);
    expect(requirementStatus({}, [], true)).toBe('reviewed');
    expect(requirementStatus({}, [{ status: 'uploaded' }], true)).toBe('reviewed');
    expect(requirementStatus({}, [{ status: 'reviewed' }], false)).toBe('pending');
    expect(requirementStatus({ isNotApplicable: true }, [], true)).toBe('notApplicable');
  });
});
