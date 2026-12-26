// Orders that count towards a table's bill.
export const liveOrders = session => (session?.orders || []).filter(order => order.status !== 'CANCELLED');
// Large guest orders that staff must approve before the kitchen sees them.
export const waitingOrders = session => (session?.orders || []).filter(order => order.status === 'NEEDS_APPROVAL');
// The kitchen has not started these, so staff can still cancel them.
export const canCancel = order => ['NEEDS_APPROVAL', 'PENDING'].includes(order.status);
export const STATUS_TEXT = { NEEDS_APPROVAL: 'Needs approval', PENDING: 'Waiting for the kitchen', COOKING: 'Cooking', READY: 'Ready', SERVED: 'Served', CANCELLED: 'Cancelled' };
