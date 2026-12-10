// Plain-language names for guest requests, shared by the staff screens.
const LABELS = {
  NEEDS_WATER: 'Water requested',
  NEEDS_NAPKINS: 'Napkins requested',
  NEEDS_WAITER: 'Waiter called',
  BILL_REQUESTED: 'Bill requested',
};

export const alertLabel = (alert) => LABELS[alert] || (alert ? 'Needs attention' : '');
