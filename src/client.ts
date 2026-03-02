import { registerPlugin } from '@capacitor/core';

import type {
  HardwareTransportPlugin,
  DiscoverOptions,
  ConnectOptions,
  WriteOptions,
  PermissionStatus,
  DeviceInfo,
} from './definitions';
import { getQueue } from './queue';

// Internal raw plugin instance
export const HardwareTransportRaw = registerPlugin<HardwareTransportPlugin>('HardwareTransport', {
  web: () => import('./web').then((m) => new m.HardwareTransportWeb()),
});

class HardwareTransportClientClass {
  private queue = getQueue(true);

  public enableQueue() {
    this.queue = getQueue(true);
  }

  public disableQueue() {
    this.queue = getQueue(false);
  }

  public async checkPermissions(): Promise<PermissionStatus> {
    return this.queue(async () => {
      return await HardwareTransportRaw.checkPermissions();
    });
  }

  public async requestPermissions(): Promise<PermissionStatus> {
    return this.queue(async () => {
      return await HardwareTransportRaw.requestPermissions();
    });
  }

  public async discoverDevices(options: DiscoverOptions): Promise<{ devices: DeviceInfo[] }> {
    return this.queue(async () => {
      return await HardwareTransportRaw.discoverDevices(options);
    });
  }

  public async connect(options: ConnectOptions): Promise<void> {
    return this.queue(async () => {
      await HardwareTransportRaw.connect(options);
    });
  }

  public async disconnect(): Promise<void> {
    return this.queue(async () => {
      await HardwareTransportRaw.disconnect();
    });
  }

  public async write(options: WriteOptions): Promise<void> {
    return this.queue(async () => {
      let base64Data = typeof options.data === 'string' ? options.data : '';

      if (typeof options.data !== 'string') {
        const bytes = options.data instanceof Uint8Array ? options.data : new Uint8Array(options.data);
        let binary = '';
        const len = bytes.byteLength;
        for (let i = 0; i < len; i++) {
          binary += String.fromCharCode(bytes[i]);
        }
        base64Data = btoa(binary);
      }

      await HardwareTransportRaw.write({ ...options, data: base64Data });
    });
  }
}

export const HardwareTransportClient = new HardwareTransportClientClass();
