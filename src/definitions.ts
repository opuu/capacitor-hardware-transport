import type { PermissionState } from '@capacitor/core';

export interface PermissionStatus {
  /**
   * Permission state for Bluetooth devices.
   *
   * @since 0.0.1
   */
  bluetooth: PermissionState;

  /**
   * Permission state for USB devices.
   *
   * @since 0.0.1
   */
  usb: PermissionState;

  /**
   * Permission state for Network traffic (TCP/IP).
   *
   * @since 0.0.1
   */
  network: PermissionState;
}

export interface DeviceInfo {
  /**
   * Human-readable name of the device.
   *
   * @since 0.0.1
   */
  name?: string;

  /**
   * Connection address of the device.
   * - IP Address (`192.168.1.100`) for Network connections
   * - MAC address (`00:11:22:33:44:55`) for Bluetooth on Android/System
   * - Unique ID (`id`) for Web Bluetooth / BLE on iOS
   * - Serial Number or `vendorId:productId` for USB
   *
   * @since 0.0.1
   */
  address: string;

  /**
   * USB Vendor ID (for USB connection types).
   *
   * @since 0.0.1
   */
  vendorId?: string;

  /**
   * USB Product ID (for USB connection types).
   *
   * @since 0.0.1
   */
  productId?: string;
}

export interface DiscoverOptions {
  /**
   * The type of peripheral hardware to scan for.
   *
   * @since 0.0.1
   */
  type: 'USB' | 'BLUETOOTH' | 'NETWORK';

  /**
   * [Bluetooth] Optional array of Service UUIDs to filter discovered BLE peripherals natively.
   *
   * @example ["18F0", "FFF0", "000018f0-0000-1000-8000-00805f9b34fb"]
   * @since 0.0.1
   */
  services?: string[];

  /**
   * [USB] Optional Vendor ID to filter discovered USB devices.
   *
   * @since 0.0.1
   */
  vendorId?: number;

  /**
   * [USB] Optional Product ID to filter discovered USB devices.
   *
   * @since 0.0.1
   */
  productId?: number;
}

export interface ConnectOptions {
  /**
   * The type of peripheral hardware to connect to.
   *
   * @since 0.0.1
   */
  type: 'USB' | 'BLUETOOTH' | 'NETWORK';

  /**
   * The connection address mapped to the queried hardware device.
   * Obtain this address via `discoverDevices()`.
   *
   * @since 0.0.1
   */
  address: string;

  /**
   * Override port for Network (TCP/WebSocket) connections.
   *
   * @default 9100
   * @since 0.0.1
   */
  port?: number;

  /**
   * Timeout in milliseconds for hardware connection attempts.
   *
   * @default 5000
   * @since 0.0.1
   */
  timeout?: number;

  /**
   * Request specific MTU (Maximum Transmission Unit) size for Bluetooth LE connections.
   * Android/iOS only. Use this if your peripheral expects larger payload chunks.
   *
   * @since 0.0.1
   */
  mtu?: number;
}

export interface AutoReconnectOptions {
  /**
   * Timeout in milliseconds for the reconnection attempt.
   *
   * @default 5000
   * @since 0.0.2
   */
  timeout?: number;

  /**
   * Maximum number of reconnection attempts before failing.
   *
   * @default 1
   * @since 0.0.2
   */
  maxRetries?: number;
}

export interface WriteOptions {
  /**
   * Raw byte payload to write. The wrapper client handles Base64 encoding natively for Capacitor.
   * For sending ESC/POS or ZPL strings directly, convert them to Uint8Array using an encoder first.
   *
   * @since 0.0.1
   */
  data: Uint8Array | number[] | string;

  /**
   * Timeout in milliseconds for the write operation.
   *
   * @default 5000
   * @since 0.0.1
   */
  timeout?: number;
}

export interface HardwareTransportPlugin {
  /**
   * Checks the status of specific hardware connection permissions natively.
   *
   * @since 0.0.1
   * @returns {Promise<PermissionStatus>} The current state of hardware permissions.
   */
  checkPermissions(): Promise<PermissionStatus>;

  /**
   * Requests necessary hardware discovery/connection permissions from the user.
   * Prompts platform-specific system dialogs.
   *
   * @since 0.0.1
   * @returns {Promise<PermissionStatus>} The current state of hardware permissions after user action.
   */
  requestPermissions(): Promise<PermissionStatus>;

  /**
   * Triggers a hardware scan for the specified connection type.
   * Yields a list of devices available for connection.
   *
   * @param options Strategy and filters for the device scan.
   * @since 0.0.1
   * @returns {Promise<{ devices: DeviceInfo[] }>} A list of matching peripherals.
   */
  discoverDevices(options: DiscoverOptions): Promise<{ devices: DeviceInfo[] }>;

  /**
   * Attempts to establish an Input/Output stream with the specified hardware peripheral.
   *
   * @param options Information identifying the device to connect to.
   * @since 0.0.1
   */
  connect(options: ConnectOptions): Promise<void>;

  /**
   * Severs all active streams and closes hardware sockets.
   * Retains the "Last Device" record in memory for `autoReconnect()`.
   *
   * @since 0.0.1
   */
  disconnect(): Promise<void>;

  /**
   * Enqueues a payload into the active hardware stream buffer.
   * The underlying native plugins expect a Base64 encoded string payload. If using `HardwareTransportClient`, bytes are encoded automatically.
   *
   * @param options Payload and transmission configuration.
   * @since 0.0.1
   */
  write(options: WriteOptions): Promise<void>;

  /**
   * Returns the last successfully connected device options, or null if no device has been connected.
   * Useful for UI state restoration (e.g. displaying "Last Connected Printer").
   *
   * @since 0.0.2
   * @returns {Promise<ConnectOptions | null>} Options of the last successful connection.
   */
  getLastDevice(): Promise<ConnectOptions | null>;

  /**
   * Removes the persisted last device, preventing future auto-reconnect calls from using it.
   * Call this explicitly when the user requests to "Forget Device" or disconnects intentionally.
   *
   * @since 0.0.2
   */
  clearLastDevice(): Promise<void>;

  /**
   * Attempts to automatically reconnect to the last successfully connected device.
   * Uses localStorage persistence under the hood. Fails safely if no previous device exists.
   *
   * @param options Tuning for connection retries.
   * @since 0.0.2
   * @returns {Promise<boolean>} True if connection succeeded, false if aborted.
   */
  autoReconnect(options?: AutoReconnectOptions): Promise<boolean>;
}
