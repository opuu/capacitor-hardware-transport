package rocks.opu.htransport;

import android.annotation.SuppressLint;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothGatt;
import android.bluetooth.BluetoothGattCallback;
import android.bluetooth.BluetoothGattCharacteristic;
import android.bluetooth.BluetoothGattService;
import android.bluetooth.BluetoothProfile;
import android.bluetooth.BluetoothSocket;
import android.content.Context;
import android.os.Build;
import java.io.OutputStream;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class BleDevice implements Device {

    private Context context;
    private String address;

    // Classic SPP
    private BluetoothSocket bluetoothSocket;
    private OutputStream bluetoothOut;

    // BLE GATT
    private BluetoothGatt bluetoothGatt;
    private BluetoothGattCharacteristic writeCharacteristic;

    // Callbacks
    private HardwareTransport.ConnectCallback connectCallback;

    private ExecutorService executor = Executors.newSingleThreadExecutor();

    private static final UUID SPP_UUID = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB");

    public BleDevice(Context context, String address) {
        this.context = context;
        this.address = address;
    }

    @Override
    public String getId() {
        return address;
    }

    @Override
    public String getType() {
        return "BLUETOOTH";
    }

    @SuppressLint("MissingPermission")
    @Override
    public void connect(int timeout, HardwareTransport.ConnectCallback callback) {
        this.connectCallback = callback;
        executor.submit(() -> {
            try {
                BluetoothAdapter adapter = BluetoothAdapter.getDefaultAdapter();
                BluetoothDevice device = adapter.getRemoteDevice(address);

                // Try Classic SPP first
                try {
                    bluetoothSocket = device.createRfcommSocketToServiceRecord(SPP_UUID);
                    bluetoothSocket.connect();
                    bluetoothOut = bluetoothSocket.getOutputStream();
                    notifyConnectSuccess();
                    return;
                } catch (Exception sppException) {
                    // SPP failed, clean up socket and fall back to BLE GATT
                    try {
                        if (bluetoothSocket != null) bluetoothSocket.close();
                    } catch (Exception ignored) {}
                    bluetoothSocket = null;

                    // Fallback to LE GATT
                    bluetoothGatt = device.connectGatt(context, false, gattCallback);
                }
            } catch (Exception e) {
                notifyConnectError(e.getMessage() != null ? e.getMessage() : "Bluetooth Connection failed");
            }
        });
    }

    private void notifyConnectSuccess() {
        if (connectCallback != null) {
            connectCallback.onSuccess();
            connectCallback = null;
        }
    }

    private void notifyConnectError(String error) {
        if (connectCallback != null) {
            connectCallback.onError(error);
            connectCallback = null;
        }
    }

    private final BluetoothGattCallback gattCallback = new BluetoothGattCallback() {
        @SuppressLint("MissingPermission")
        @Override
        public void onConnectionStateChange(BluetoothGatt gatt, int status, int newState) {
            if (newState == BluetoothProfile.STATE_CONNECTED) {
                // Connected, now discover services
                gatt.discoverServices();
            } else if (newState == BluetoothProfile.STATE_DISCONNECTED) {
                notifyConnectError("BLE disconnected unexpectedly");
                disconnect();
            }
        }

        @SuppressLint("MissingPermission")
        @Override
        public void onServicesDiscovered(BluetoothGatt gatt, int status) {
            if (status == BluetoothGatt.GATT_SUCCESS) {
                List<BluetoothGattService> services = gatt.getServices();
                for (BluetoothGattService service : services) {
                    for (BluetoothGattCharacteristic characteristic : service.getCharacteristics()) {
                        int properties = characteristic.getProperties();
                        if (
                            (properties & BluetoothGattCharacteristic.PROPERTY_WRITE) != 0 ||
                            (properties & BluetoothGattCharacteristic.PROPERTY_WRITE_NO_RESPONSE) != 0
                        ) {
                            if (writeCharacteristic == null) {
                                writeCharacteristic = characteristic;
                            }
                        }
                    }
                }

                if (writeCharacteristic != null) {
                    notifyConnectSuccess();
                } else {
                    notifyConnectError("No writable BLE characteristic found");
                    disconnect();
                }
            } else {
                notifyConnectError("BLE Service discovery failed with status: " + status);
                disconnect();
            }
        }
    };

    @SuppressLint("MissingPermission")
    @Override
    public void disconnect() {
        try {
            if (bluetoothSocket != null) bluetoothSocket.close();
        } catch (Exception ignored) {}
        try {
            if (bluetoothOut != null) bluetoothOut.close();
        } catch (Exception ignored) {}

        try {
            if (bluetoothGatt != null) {
                bluetoothGatt.disconnect();
                bluetoothGatt.close();
            }
        } catch (Exception ignored) {}

        bluetoothSocket = null;
        bluetoothOut = null;
        bluetoothGatt = null;
        writeCharacteristic = null;
    }

    @SuppressLint("MissingPermission")
    @Override
    @SuppressWarnings("deprecation")
    public void write(byte[] data, HardwareTransport.WriteCallback callback) {
        if (bluetoothOut == null && (bluetoothGatt == null || writeCharacteristic == null)) {
            callback.onError("Not connected to Bluetooth socket or GATT characteristic");
            return;
        }
        executor.submit(() -> {
            try {
                if (bluetoothOut != null) {
                    // Classic SPP write
                    int chunkSize = 1024;
                    int offset = 0;
                    while (offset < data.length) {
                        int length = Math.min(chunkSize, data.length - offset);
                        bluetoothOut.write(data, offset, length);
                        offset += length;
                        Thread.sleep(10);
                    }
                    bluetoothOut.flush();
                } else if (bluetoothGatt != null && writeCharacteristic != null) {
                    // BLE GATT write (default MTU 20 bytes payload)
                    int chunkSize = 20;
                    int offset = 0;
                    while (offset < data.length) {
                        int length = Math.min(chunkSize, data.length - offset);
                        byte[] chunk = new byte[length];
                        System.arraycopy(data, offset, chunk, 0, length);

                        if (Build.VERSION.SDK_INT >= 33) {
                            int writeType =
                                (writeCharacteristic.getProperties() & BluetoothGattCharacteristic.PROPERTY_WRITE_NO_RESPONSE) != 0
                                    ? BluetoothGattCharacteristic.WRITE_TYPE_NO_RESPONSE
                                    : BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT;
                            bluetoothGatt.writeCharacteristic(writeCharacteristic, chunk, writeType);
                        } else {
                            writeCharacteristic.setValue(chunk);
                            if ((writeCharacteristic.getProperties() & BluetoothGattCharacteristic.PROPERTY_WRITE_NO_RESPONSE) != 0) {
                                writeCharacteristic.setWriteType(BluetoothGattCharacteristic.WRITE_TYPE_NO_RESPONSE);
                            } else {
                                writeCharacteristic.setWriteType(BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT);
                            }
                            bluetoothGatt.writeCharacteristic(writeCharacteristic);
                        }

                        offset += length;
                        Thread.sleep(10); // Flow control
                    }
                }
                callback.onSuccess();
            } catch (Exception e) {
                callback.onError(e.getMessage() != null ? e.getMessage() : "Write failed");
                disconnect();
            }
        });
    }
}
