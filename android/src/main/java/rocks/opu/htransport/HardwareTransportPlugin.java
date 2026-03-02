package rocks.opu.htransport;

import android.Manifest;
import android.os.Build;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import org.json.JSONArray;

@CapacitorPlugin(
    name = "HardwareTransport",
    permissions = {
        @Permission(
            alias = "bluetooth",
            strings = {
                Manifest.permission.BLUETOOTH,
                Manifest.permission.BLUETOOTH_ADMIN,
                Manifest.permission.BLUETOOTH_CONNECT,
                Manifest.permission.BLUETOOTH_SCAN,
                Manifest.permission.ACCESS_FINE_LOCATION
            }
        ),
        @Permission(alias = "network", strings = { Manifest.permission.INTERNET }),
        @Permission(
            alias = "usb",
            strings = {
                /* USB permissions are typically runtime granted via UsbManager or not explicitly string-listed in SDK 23+ beyond AndroidManifest.xml. Mocking the key for permission checks */
            }
        )
    }
)
public class HardwareTransportPlugin extends Plugin {

    private HardwareTransport implementation;
    private String activeAddress;

    @Override
    public void load() {
        implementation = new HardwareTransport(getContext(), this::fireDisconnected);
    }

    private void fireDisconnected(String deviceId) {
        JSObject ret = new JSObject();
        ret.put("type", "HARDWARE");
        ret.put("address", deviceId);
        notifyListeners("deviceDisconnected", ret);
    }

    @PluginMethod
    public void discoverDevices(PluginCall call) {
        String type = call.getString("type");
        if (type == null) {
            call.reject("Must provide connection type (USB/BLUETOOTH/NETWORK)");
            return;
        }

        Integer vendorId = call.getInt("vendorId");
        Integer productId = call.getInt("productId");

        try {
            JSONArray devices = implementation.discoverDevices(type, vendorId, productId);
            JSObject ret = new JSObject();
            ret.put("devices", devices);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Failed to discover devices: " + e.getMessage(), e);
        }
    }

    @PluginMethod
    public void connect(PluginCall call) {
        String type = call.getString("type");
        String address = call.getString("address");
        Integer port = call.getInt("port", 9100);

        if (type == null || address == null) {
            call.reject("Must provide type and address");
            return;
        }

        this.activeAddress = address;

        implementation.connect(
            type,
            address,
            port,
            new HardwareTransport.ConnectCallback() {
                @Override
                public void onSuccess() {
                    call.resolve();
                }

                @Override
                public void onError(String error) {
                    call.reject(error);
                }
            }
        );
    }

    @PluginMethod
    public void disconnect(PluginCall call) {
        if (this.activeAddress != null) {
            implementation.disconnect(this.activeAddress);
            this.activeAddress = null;
        } else {
            implementation.disconnectAll();
        }
        call.resolve();
    }

    @PluginMethod
    public void write(PluginCall call) {
        String data = call.getString("data");
        String address = call.getString("address", this.activeAddress);
        
        if (data == null) {
            call.reject("Must provide base64 data");
            return;
        }
        if (address == null) {
            call.reject("No active connection address found to write to");
            return;
        }

        implementation.write(
            address,
            data,
            new HardwareTransport.WriteCallback() {
                @Override
                public void onSuccess() {
                    call.resolve();
                }

                @Override
                public void onError(String error) {
                    call.reject(error);
                }
            }
        );
    }
}
