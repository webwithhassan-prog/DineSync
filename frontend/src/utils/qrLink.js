import { getRestaurant } from '../services/api';

// A phone cannot open "localhost": that name means the phone itself.
export const isThisComputerOnly = host => /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host.trim());

// Wi-Fi-only addresses work in the restaurant but nowhere else, and change if the router hands out a new one.
export const isLocalNetwork = host => {
  const name = host.trim().replace(/:\d+$/, '').toLowerCase();
  return /^10\./.test(name) || /^192\.168\./.test(name) || /^172\.(1[6-9]|2\d|3[01])\./.test(name) || name.endsWith('.local');
};

export const defaultQrHost = () => {
  const lan = typeof __DINESYNC_LAN_ADDRESS__ === 'string' ? __DINESYNC_LAN_ADDRESS__ : '';
  if (!isThisComputerOnly(window.location.host) || !lan) return window.location.host;
  return window.location.port ? `${lan}:${window.location.port}` : lan;
};

export const tableLink = (host, tableNumber, token) =>
  `${window.location.protocol}//${host.trim()}/table/${tableNumber}?restaurant=${encodeURIComponent(getRestaurant())}&qr=${encodeURIComponent(token)}`;
