import { WebPlugin } from '@capacitor/core';

import type {
  HardwareTransportPlugin,
  PermissionStatus,
  DiscoverOptions,
  DeviceInfo,
  ConnectOptions,
  WriteOptions,
} from './definitions';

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
      const nav: any = navigator;
      if (!nav.usb) throw new Error('WebUSB not supported on this browser.');
      const device = await nav.usb.requestDevice({ filters: [] });
      const address = device.serialNumber || Math.random().toString(36).substring(7);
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
      const nav: any = navigator;
      if (!nav.bluetooth) throw new Error('Web Bluetooth not supported.');
      let bluetoothOptions: any = { acceptAllDevices: true };

      if (options.services && options.services.length > 0) {
        bluetoothOptions = {
          filters: [{ services: options.services }],
          optionalServices: options.services,
        };
      }

      const device = await nav.bluetooth.requestDevice(bluetoothOptions);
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

  async connect(options: ConnectOptions): Promise<void> {
    await this.disconnect();
    this.activeType = options.type;

    if (options.type === 'USB') {
      const device = this.discoveredDevices[options.address];
      if (!device) throw new Error('Device not found. Call discoverDevices first.');
      await device.open();
      if (device.configuration === null) {
        await device.selectConfiguration(1);
      }
      await device.claimInterface(0);
      this.activeDevice = device;
    } else if (options.type === 'BLUETOOTH') {
      const device = this.discoveredDevices[options.address];
      if (!device) throw new Error('Device not found. Call discoverDevices first.');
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
}
