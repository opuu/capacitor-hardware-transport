package rocks.opu.htransport;

import android.annotation.SuppressLint;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.content.Context;
import android.hardware.usb.UsbDevice;
import android.hardware.usb.UsbManager;
import android.util.Base64;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import org.json.JSONArray;
import org.json.JSONObject;

public class HardwareTransport {

    public interface ConnectCallback {
        void onSuccess();
        void onError(String error);
    }

    public interface WriteCallback {
        void onSuccess();
        void onError(String error);
    }

    public interface DisconnectListener {
        void onDisconnected(String deviceId);
    }

    private Context context;
    private DisconnectListener disconnectListener;
    private UsbManager usbManager;

    // Manage multiple connections simultaneously
    private Map<String, Device> activeDevices = new ConcurrentHashMap<>();

    public HardwareTransport(Context context, DisconnectListener listener) {
        this.context = context;
        this.disconnectListener = listener;
        this.usbManager = (UsbManager) context.getSystemService(Context.USB_SERVICE);
    }

    @SuppressLint("MissingPermission")
    public JSONArray discoverDevices(String type, Integer filterVendorId, Integer filterProductId) throws Exception {
        JSONArray devices = new JSONArray();
        if ("NETWORK".equals(type)) {
            // TCP devices are typically discovered via known IPs or mDNS. Returning empty list for auto-discovery.
        } else if ("BLUETOOTH".equals(type)) {
            BluetoothAdapter adapter = BluetoothAdapter.getDefaultAdapter();
            if (adapter == null || !adapter.isEnabled()) {
                throw new Exception("Bluetooth is not enabled on this device");
            }
            for (BluetoothDevice device : adapter.getBondedDevices()) {
                JSONObject obj = new JSONObject();
                obj.put("name", device.getName());
                obj.put("address", device.getAddress());
                devices.put(obj);
            }
        } else if ("USB".equals(type)) {
            if (usbManager != null) {
                for (UsbDevice device : usbManager.getDeviceList().values()) {
                    if (filterVendorId != null && device.getVendorId() != filterVendorId) continue;
                    if (filterProductId != null && device.getProductId() != filterProductId) continue;

                    JSONObject obj = new JSONObject();
                    obj.put("name", device.getProductName());
                    obj.put("address", device.getDeviceName());
                    obj.put("vendorId", String.valueOf(device.getVendorId()));
                    obj.put("productId", String.valueOf(device.getProductId()));
                    devices.put(obj);
                }
            }
        } else {
            throw new Exception("Unknown type: " + type);
        }
        return devices;
    }

    public void connect(String type, String address, int port, ConnectCallback callback) {
        Device deviceHandler;

        if ("NETWORK".equals(type)) {
            deviceHandler = new TcpDevice(address, port);
        } else if ("BLUETOOTH".equals(type)) {
            deviceHandler = new BleDevice(context, address);
        } else if ("USB".equals(type)) {
            deviceHandler = new UsbDeviceHandler(context, address);
        } else {
            callback.onError("Unknown connection type");
            return;
        }

        disconnect(deviceHandler.getId()); // Disconnect existing stream on this address if any

        deviceHandler.connect(
            5000,
            new ConnectCallback() {
                @Override
                public void onSuccess() {
                    activeDevices.put(deviceHandler.getId(), deviceHandler);
                    callback.onSuccess();
                }

                @Override
                public void onError(String error) {
                    callback.onError(error);
                }
            }
        );
    }

    public void disconnect(String address) {
        Device device = activeDevices.remove(address);
        if (device != null) {
            device.disconnect();
            if (disconnectListener != null) {
                disconnectListener.onDisconnected(address);
            }
        }
    }

    public void disconnectAll() {
        for (Map.Entry<String, Device> entry : activeDevices.entrySet()) {
            entry.getValue().disconnect();
            if (disconnectListener != null) {
                disconnectListener.onDisconnected(entry.getKey());
            }
        }
        activeDevices.clear();
    }

    public void write(String address, String base64Data, WriteCallback callback) {
        Device device = activeDevices.get(address);
        if (device == null) {
            callback.onError("No active connection for address: " + address);
            return;
        }

        try {
            byte[] data = Base64.decode(base64Data, Base64.DEFAULT);
            device.write(
                data,
                new WriteCallback() {
                    @Override
                    public void onSuccess() {
                        callback.onSuccess();
                    }

                    @Override
                    public void onError(String error) {
                        callback.onError(error);
                        // Drop connection on error natively
                        disconnect(address);
                    }
                }
            );
        } catch (Exception e) {
            callback.onError("Invalid Base64 Data");
        }
    }
}
