import { PAYOUT_EXPORT_PARAMS } from '@/server/api/payouts';
import { streamCsvExport } from '@/server/csv-export';

/** Downloads the payouts matching the list's filters (`GET /admin/v1/payouts/export.csv`). */
export async function GET(request: Request) {
  return streamCsvExport(request, '/admin/v1/payouts/export.csv', PAYOUT_EXPORT_PARAMS, 'velo-payouts');
}
