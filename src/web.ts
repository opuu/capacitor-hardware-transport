import { WebPlugin } from '@capacitor/core';

import type {
  HardwareTransportPlugin,
  PermissionStatus,
  DiscoverOptions,
  DeviceInfo,
  ConnectOptions,
  WriteOptions,
  AutoReconnectOptions,
} from './definitions';

interface NavigatorWithHardware extends Navigator {
  usb?: any;
  bluetooth?: any;
}

export class HardwareTransportWeb extends WebPlugin implements HardwareTransportPlugin {
  private activeDevice: any = null;
  private activeType: 'USB' | 'BLUETOOTH' | 'NETWORK' | null = null;
  private discoveredDevices: Record<string, any> = {};

  async checkPermissions(): Promise<PermissionStatus> {
    return {
      bluetooth: 'granted',
      usb: 'granted',
      network: 'granted',
    };
  }

  async requestPermissions(): Promise<PermissionStatus> {
    return {
      bluetooth: 'granted',
      usb: 'granted',
      network: 'granted',
    };
  }

  async discoverDevices(options: DiscoverOptions): Promise<{ devices: DeviceInfo[] }> {
    if (options.type === 'USB') {
      const nav: NavigatorWithHardware = navigator;
      if (!nav.usb) throw new Error('WebUSB not supported on this browser.');

      const device = await nav.usb.requestDevice({ filters: [] });
      console.log('[HardwareTransport] Raw USB device:', device);

      // Use serialNumber when available; fall back to a stable vendorId:productId
      // composite key so the address survives page refreshes.
      const address = device.serialNumber || `${device.vendorId}:${device.productId}`;
      this.discoveredDevices[address] = device;

      return {
        devices: [
          {
            name: device.productName || 'USB Device',
            address: address,
            vendorId: device.vendorId?.toString(),
            productId: device.productId?.toString(),
          },
        ],
      };
    } else if (options.type === 'BLUETOOTH') {
      const nav: NavigatorWithHardware = navigator;
      if (!nav.bluetooth) throw new Error('Web Bluetooth not supported.');

      let bluetoothOptions: any = { acceptAllDevices: true };

      if (options.services && options.services.length > 0) {
        bluetoothOptions = {
          filters: [{ services: options.services }],
          optionalServices: options.services,
        };
      } else {
        console.warn(
          '[HardwareTransport] WARNING: Discovering Bluetooth devices without "services". ' +
            'Web Bluetooth will use "acceptAllDevices: true", which PREVENTS auto-reconnect (permissions will be forgotten on reload).',
        );
        // If we must acceptAllDevices, we still need optionalServices declared to connect later
        bluetoothOptions.optionalServices = ['000018f0-0000-1000-8000-00805f9b34fb'];
      }

      const device = await nav.bluetooth.requestDevice(bluetoothOptions);
      console.log('[HardwareTransport] Raw BLE device:', device);
      const address = device.id;
      this.discoveredDevices[address] = device;
      return {
        devices: [
          {
            name: device.name || 'Bluetooth Device',
            address: address,
          },
        ],
      };
    } else if (options.type === 'NETWORK') {
      console.warn('Network discovery not supported in Web. Manually use connect() with IP.');
      return { devices: [] };
    }
    throw new Error('Unsupported connection type');
  }

  /**
   * For USB on Web: attempt to silently find a previously granted device
   * (via WebUSB's getDevices()) and populate discoveredDevices so that
   * a subsequent connect() call can succeed without a user gesture.
   */
  private async trySilentUsbReconnect(address: string): Promise<boolean> {
    const nav: NavigatorWithHardware = navigator;
    if (!nav.usb) return false;
    try {
      const grantedDevices: any[] = await nav.usb.getDevices();
      for (const device of grantedDevices) {
        // Match using the same stable key logic as discoverDevices()
        const devAddress = device.serialNumber || `${device.vendorId}:${device.productId}`;
        if (devAddress === address) {
          this.discoveredDevices[address] = device;
          return true;
        }
      }
    } catch {
      // getDevices() may not be available in all browsers
    }
    return false;
  }

  /**
   * For BLE on Web: attempt to silently find a previously granted device
   * (via Web Bluetooth's getDevices()) and populate discoveredDevices so that
   * a subsequent connect() call can succeed without a user gesture.
   */
  private async trySilentBleReconnect(address: string): Promise<boolean> {
    const nav: NavigatorWithHardware = navigator;
    if (!nav.bluetooth) {
      console.warn('[HardwareTransport] BLE not supported in this browser');
      return false;
    }
    if (typeof nav.bluetooth.getDevices !== 'function') {
      console.warn('[HardwareTransport] navigator.bluetooth.getDevices() not supported — cannot silent-reconnect BLE');
      return false;
    }
    try {
      const grantedDevices: any[] = await nav.bluetooth.getDevices();
      console.log(
        `[HardwareTransport] BLE getDevices() returned ${grantedDevices.length} device(s):`,
        grantedDevices.map((d: any) => ({ id: d.id, name: d.name })),
      );
      console.log('[HardwareTransport] Looking for id:', address);
      for (const device of grantedDevices) {
        if (device.id === address) {
          console.log('[HardwareTransport] Silent BLE reconnect matched:', device);
          this.discoveredDevices[address] = device;
          return true;
        }
      }
      console.warn('[HardwareTransport] No BLE device matched the saved address.');
    } catch (err) {
      console.warn('[HardwareTransport] getDevices() threw:', err);
    }
    return false;
  }

  async connect(options: ConnectOptions): Promise<void> {
    await this.disconnect();
    this.activeType = options.type;

    if (options.type === 'USB') {
      // If device not already in discoveredDevices (e.g. auto-reconnect path),
      // attempt a silent lookup from previously granted devices first.
      if (!this.discoveredDevices[options.address]) {
        const found = await this.trySilentUsbReconnect(options.address);
        if (!found) {
          throw new Error('USB device not found in browser granted list. Call discoverDevices() to prompt the user.');
        }
      }
      const device = this.discoveredDevices[options.address];
      await device.open();
      if (device.configuration === null) {
        await device.selectConfiguration(1);
      }
      await device.claimInterface(0);
      this.activeDevice = device;
    } else if (options.type === 'BLUETOOTH') {
      // If device not in discoveredDevices (e.g. after a page refresh),
      // attempt a silent lookup from previously granted BLE devices first.
      if (!this.discoveredDevices[options.address]) {
        const found = await this.trySilentBleReconnect(options.address);
        if (!found) {
          throw new Error('Device not found. Call discoverDevices() to prompt the user.');
        }
      }
      const device = this.discoveredDevices[options.address];
      if (!device.gatt) throw new Error('GATT not found on device');
      await device.gatt.connect();
      this.activeDevice = device;
    } else if (options.type === 'NETWORK') {
      const port = options.port || 9100;
      const wsUrl = `ws://${options.address}:${port}`;
      return new Promise((resolve, reject) => {
        const ws = new WebSocket(wsUrl);
        ws.binaryType = 'arraybuffer';
        ws.onopen = () => {
          this.activeDevice = ws;
          resolve();
        };
        ws.onerror = () => {
          reject(
            new Error('WebSocket connection failed. Ensure a WebSocket-to-TCP proxy is running on target ' + wsUrl),
          );
        };
        ws.onclose = () => {
          this.notifyListeners('deviceDisconnected', { type: 'NETWORK' });
        };
      });
    }
  }

  async disconnect(): Promise<void> {
    if (this.activeType === 'NETWORK' && this.activeDevice instanceof WebSocket) {
      this.activeDevice.close();
    } else if (this.activeType === 'BLUETOOTH' && this.activeDevice?.gatt?.connected) {
      this.activeDevice.gatt.disconnect();
    } else if (this.activeType === 'USB' && this.activeDevice?.opened) {
      await this.activeDevice.close();
    }
    this.activeDevice = null;
    this.activeType = null;
  }

  private base64ToUint8Array(base64: string): Uint8Array {
    const raw = window.atob(base64);
    const rawLength = raw.length;
    const array = new Uint8Array(new ArrayBuffer(rawLength));
    for (let i = 0; i < rawLength; i++) {
      array[i] = raw.charCodeAt(i);
    }
    return array;
  }

  async write(options: WriteOptions): Promise<void> {
    // The client wrapper ensures this is a base64 string before it reaches the raw web plugin
    const data = this.base64ToUint8Array(options.data as string);

    if (this.activeType === 'NETWORK' && this.activeDevice instanceof WebSocket) {
      if (this.activeDevice.readyState === WebSocket.OPEN) {
        this.activeDevice.send(data);
        return;
      }
      throw new Error('WebSocket is not open');
    } else if (this.activeType === 'BLUETOOTH' && this.activeDevice) {
      const server = this.activeDevice.gatt;
      if (!server.connected) throw new Error('Bluetooth device not connected');
      // Replace with actual peripheral service/characteristic UUIDs
      const service = await server.getPrimaryService('000018f0-0000-1000-8000-00805f9b34fb');
      const characteristic = await service.getCharacteristic('00002af1-0000-1000-8000-00805f9b34fb');

      // Write in 20-byte chunks
      const chunkSize = 20;
      for (let i = 0; i < data.length; i += chunkSize) {
        const chunk = data.slice(i, i + chunkSize);
        await characteristic.writeValue(chunk);
      }
      return;
    } else if (this.activeType === 'USB' && this.activeDevice) {
      if (!this.activeDevice.opened) throw new Error('USB device is not opened.');

      // Assuming bulk OUT endpoint is 1 for now.
      // TODO: dynamically discover the correct OUT endpoint in production.
      const endpoint = 1;
      await this.activeDevice.transferOut(endpoint, data.buffer);
      return;
    }

    throw new Error('No active connection or device setup');
  }

  // ── Auto-reconnect interface stubs ──────────────────────────────────────────
  // The actual storage and retry logic lives in HardwareTransportClient (client.ts).
  // These stubs satisfy the HardwareTransportPlugin interface on the web platform.

  async getLastDevice(): Promise<ConnectOptions | null> {
    try {
      const raw = localStorage.getItem('ht_last_device');
      if (!raw) return null;
      return JSON.parse(raw) as ConnectOptions;
    } catch {
      return null;
    }
  }

  async clearLastDevice(): Promise<void> {
    try {
      localStorage.removeItem('ht_last_device');
    } catch {
      // Silently ignore
    }
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  async autoReconnect(_options?: AutoReconnectOptions): Promise<boolean> {
    // Delegated to HardwareTransportClient.autoReconnect() — not called directly.
    throw new Error('Call HardwareTransport.autoReconnect() from the client module instead.');
  }
}
