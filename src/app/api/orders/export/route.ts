import { ORDER_EXPORT_PARAMS } from '@/server/api/orders';
import { streamCsvExport } from '@/server/csv-export';

/** Downloads the orders matching the list's filters (`GET /admin/v1/orders/export.csv`). */
export async function GET(request: Request) {
  return streamCsvExport(request, '/admin/v1/orders/export.csv', ORDER_EXPORT_PARAMS, 'velo-orders');
}
