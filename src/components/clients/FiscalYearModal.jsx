import { FormModal } from '@/components/ui/FormModal';
import { fiscalYearService } from '@/services';

/** Adds a fiscal year to a client, or edits `year`. */
export function FiscalYearModal({ clientId, clientName, year, onSuccess, onClose }) {
  const title = year ? 'Edit fiscal year' : 'Add fiscal year';
  return (
    <FormModal title={title} description={clientName} submitLabel={year ? 'Save fiscal year' : 'Add fiscal year'}
      initialValues={year} onSuccess={onSuccess} onClose={onClose}
      action={(values) => (year ? fiscalYearService.updateFiscalYear(year.id, values) : fiscalYearService.createFiscalYear({ ...values, clientId }))}
      fields={[
        { name: 'label', label: 'Label', placeholder: 'FY 2027' },
        { name: 'startDate', label: 'Start date', type: 'date', half: true },
        { name: 'endDate', label: 'End date', type: 'date', half: true },
      ]} />
  );
}
