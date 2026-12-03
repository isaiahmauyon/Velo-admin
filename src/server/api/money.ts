/**
 * The backend stores money in kobo (`amountKobo`, `priceKobo`, ...); the console shows whole naira.
 * Overview totals (`gmv`, `commission`, `avgOrder`, `pendingPayouts`) have no unit in their names
 * and the guide doesn't say. We assume kobo like the rest of the API. If the dashboard shows
 * amounts 100x too small, the backend sends naira: change this one function.
 */
export const fromApiMoney = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) ? value / 100 : 0);
