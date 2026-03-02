import type { PermissionState } from '@capacitor/core';

export interface PermissionStatus {
  /**
   * Permission state for Bluetooth devices.
   */
  bluetooth: PermissionState;
  /**
   * Permission state for USB devices.
   */
  usb: PermissionState;
  /**
   * Permission state for Network traffic (TCP/IP).
   */
  network: PermissionState;
}

export interface DeviceInfo {
  /**
   * Human-readable name of the device.
   */
  name?: string;
  /**
   * Connection address of the device (IP Address, MAC address, or USB UUID).
   */
  address: string;
  /**
   * USB Vendor ID (for USB connection types).
   */
  vendorId?: string;
  /**
   * USB Product ID (for USB connection types).
   */
  productId?: string;
}

export interface DiscoverOptions {
  /**
   * The type of peripheral hardware to scan for.
   */
  type: 'USB' | 'BLUETOOTH' | 'NETWORK';

  /**
   * [Bluetooth] Optional array of Service UUIDs (e.g. ['18F0', 'FFF0']) to filter discovered BLE peripherals.
   * Useful for finding specific types of hardware natively.
   */
  services?: string[];

  /**
   * [USB] Optional Vendor ID to filter discovered USB devices.
   */
  vendorId?: number;

  /**
   * [USB] Optional Product ID to filter discovered USB devices.
   */
  productId?: number;
}

export interface ConnectOptions {
  /**
   * The type of peripheral hardware to connect to.
   */
  type: 'USB' | 'BLUETOOTH' | 'NETWORK';
  /**
   * The connection address mapped to the queried hardware device.
   */
  address: string;
  /**
   * Override port for Network connections. (Default: 9100)
   */
  port?: number;
  /**
   * Timeout in milliseconds for hardware connection attempts. (Default: 5000)
   */
  timeout?: number;
  /**
   * Request specific MTU (Maximum Transmission Unit) size for Bluetooth LE connections.
   */
  mtu?: number;
}

export interface WriteOptions {
  /**
   * Raw byte payload to write. The Client automatically handles Base64 conversion natively.
   */
  data: Uint8Array | number[] | string;
  /**
   * Timeout in milliseconds for the write operation. (Default: 5000)
   */
  timeout?: number;
}

export interface HardwareTransportPlugin {
  /**
   * Checks the status of specific hardware connection permissions natively.
   */
  checkPermissions(): Promise<PermissionStatus>;

  /**
   * Requests necessary hardware discovery/connection permissions from the user.
   */
  requestPermissions(): Promise<PermissionStatus>;

  /**
   * Triggers a hardware scan for the specified connection type.
   */
  discoverDevices(options: DiscoverOptions): Promise<{ devices: DeviceInfo[] }>;

  /**
   * Attempts to establish an Input/Output stream with the specified hardware peripheral.
   */
  connect(options: ConnectOptions): Promise<void>;

  /**
   * Severes all active streams and closes hardware sockets.
   */
  disconnect(): Promise<void>;

  /**
   * Enqueues a Base64-encoded string payload into the active hardware stream buffer.
   */
  write(options: WriteOptions): Promise<void>;
}
