import { registerPlugin } from '@capacitor/core';

import type {
  HardwareTransportPlugin,
  DiscoverOptions,
  ConnectOptions,
  WriteOptions,
  PermissionStatus,
  DeviceInfo,
  AutoReconnectOptions,
} from './definitions';
import { getQueue } from './queue';

// Internal raw plugin instance
export const HardwareTransportRaw = registerPlugin<HardwareTransportPlugin>('HardwareTransport', {
  web: () => import('./web').then((m) => new m.HardwareTransportWeb()),
});

const LAST_DEVICE_KEY = 'ht_last_device';

function persistLastDevice(options: ConnectOptions): void {
  try {
    localStorage.setItem(LAST_DEVICE_KEY, JSON.stringify(options));
  } catch {
    // localStorage unavailable (e.g. SSR). Silently ignore.
  }
}

function readLastDevice(): ConnectOptions | null {
  try {
    const raw = localStorage.getItem(LAST_DEVICE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as ConnectOptions;
  } catch {
    return null;
  }
}

function removeLastDevice(): void {
  try {
    localStorage.removeItem(LAST_DEVICE_KEY);
  } catch {
    // Silently ignore.
  }
}

class HardwareTransportClientClass {
  private queue = getQueue(true);

  /**
   * Enables the internal command queue. Future calls to hardware methods
   * will be executed sequentially to prevent overlapping writes capable of crashing
   * physical hardware peripherals like BLE/USB printers.
   *
   * @since 0.0.1
   */
  public enableQueue(): void {
    this.queue = getQueue(true);
  }

  /**
   * Disables the internal command queue. Future calls to hardware methods will execute immediately.
   *
   * @since 0.0.1
   */
  public disableQueue(): void {
    this.queue = getQueue(false);
  }

  /**
   * Checks the status of specific hardware connection permissions natively.
   *
   * @since 0.0.1
   * @returns {Promise<PermissionStatus>} The current state of hardware permissions.
   */
  public async checkPermissions(): Promise<PermissionStatus> {
    return this.queue(async () => {
      return await HardwareTransportRaw.checkPermissions();
    });
  }

  /**
   * Requests necessary hardware discovery/connection permissions from the user.
   *
   * @since 0.0.1
   * @returns {Promise<PermissionStatus>} The current state of hardware permissions after user action.
   */
  public async requestPermissions(): Promise<PermissionStatus> {
    return this.queue(async () => {
      return await HardwareTransportRaw.requestPermissions();
    });
  }

  /**
   * Triggers a hardware scan for the specified connection type.
   *
   * @param options Strategy and filters for the device scan.
   * @since 0.0.1
   * @returns {Promise<{ devices: DeviceInfo[] }>} A list of matching peripherals.
   */
  public async discoverDevices(options: DiscoverOptions): Promise<{ devices: DeviceInfo[] }> {
    return this.queue(async () => {
      return await HardwareTransportRaw.discoverDevices(options);
    });
  }

  /**
   * Attempts to establish an Input/Output stream with the specified hardware peripheral.
   * Successfully connected devices are automatically persisted to allow for subsequent `autoReconnect()` calls.
   *
   * @param options Information identifying the device to connect to.
   * @since 0.0.1
   */
  public async connect(options: ConnectOptions): Promise<void> {
    return this.queue(async () => {
      await HardwareTransportRaw.connect(options);
      // Persist on success so autoReconnect() can use it later
      persistLastDevice(options);
    });
  }

  /**
   * Severs all active streams and closes hardware sockets.
   * Retains the "Last Device" record in memory for `autoReconnect()`.
   *
   * @since 0.0.1
   */
  public async disconnect(): Promise<void> {
    return this.queue(async () => {
      await HardwareTransportRaw.disconnect();
      // Preserve the last device — the user may want to auto-reconnect later
    });
  }

  /**
   * Enqueues a payload into the active hardware stream buffer.
   * Automatically encodes `Uint8Array`, `number[]`, or plain strings to Base64
   * before delegating to the native plugin layers.
   *
   * @param options Payload and transmission configuration.
   * @since 0.0.1
   */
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

  /**
   * Returns the last successfully connected device options,
   * or null if no device has ever connected.
   */
  public getLastDevice(): ConnectOptions | null {
    return readLastDevice();
  }

  /**
   * Clears the persisted last device. After this call, autoReconnect()
   * will return false until a new successful connect() is made.
   */
  public clearLastDevice(): void {
    removeLastDevice();
  }

  /**
   * Attempts to re-connect to the last successfully connected device.
   *
   * - Returns `true` if reconnection succeeded.
   * - Returns `false` if there is no persisted last device to reconnect to.
   * - Throws if a connection attempt was made but the hardware rejected it.
   *
   * On Web, USB reconnection silently tries `navigator.usb.getDevices()` first.
   * If the device is not in the browser's granted list (requires user gesture),
   * the call will throw an error so you can prompt the user to select the device.
   *
   * @param options Optional overrides for timeout and retry count.
   */
  public async autoReconnect(options?: AutoReconnectOptions): Promise<boolean> {
    const lastDevice = readLastDevice();
    if (!lastDevice) return false;

    const maxRetries = options?.maxRetries ?? 1;
    const connectOptions: ConnectOptions = {
      ...lastDevice,
      ...(options?.timeout !== undefined ? { timeout: options.timeout } : {}),
    };

    let lastError: unknown;
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        // Use the raw queue-based connect so persistence fires again on success
        await this.connect(connectOptions);
        return true;
      } catch (err) {
        lastError = err;
        if (attempt < maxRetries) {
          // Brief back-off between retries (500 ms * attempt)
          await new Promise((r) => setTimeout(r, 500 * attempt));
        }
      }
    }

    throw lastError;
  }
}

export const HardwareTransportClient = new HardwareTransportClientClass();
