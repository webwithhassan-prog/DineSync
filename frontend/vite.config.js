import os from 'node:os'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// This computer's Wi-Fi/LAN address, so a table QR made on localhost still opens on a phone.
const lanAddress = () => {
  const found = []
  for (const [name, addresses] of Object.entries(os.networkInterfaces())) {
    if (/vEthernet|WSL|Hyper-V|VirtualBox|VMware|Loopback|docker/i.test(name)) continue
    for (const entry of addresses || []) {
      if (entry.family === 'IPv4' && !entry.internal && /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(entry.address)) found.push({ name, address: entry.address })
    }
  }
  return (found.find(x => /wi-?fi|wlan|wireless/i.test(x.name)) || found[0])?.address || ''
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  define: {
    __DINESYNC_LAN_ADDRESS__: JSON.stringify(lanAddress()),
  },
  server: {
    host: '0.0.0.0',
    port: 5173,
  },
})
