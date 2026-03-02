package rocks.opu.htransport;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.app.PendingIntent;
import android.hardware.usb.UsbDevice;
import android.hardware.usb.UsbManager;
import android.hardware.usb.UsbDeviceConnection;
import android.hardware.usb.UsbEndpoint;
import android.hardware.usb.UsbInterface;
import android.hardware.usb.UsbConstants;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class UsbDeviceHandler implements Device {
    private String address;
    private Context context;
    private UsbManager usbManager;

    private UsbDeviceConnection usbConnection;
    private UsbEndpoint usbEndpointOut;
    private UsbInterface usbInterface;
    private static final String ACTION_USB_PERMISSION = "rocks.opu.htransport.USB_PERMISSION";
    private ExecutorService executor = Executors.newSingleThreadExecutor();

    public UsbDeviceHandler(Context context, String address) {
        this.context = context;
        this.address = address;
        this.usbManager = (UsbManager) context.getSystemService(Context.USB_SERVICE);
    }

    @Override
    public String getId() {
        return address;
    }

    @Override
    public String getType() {
        return "USB";
    }

    @Override
    public void connect(int timeout, HardwareTransport.ConnectCallback callback) {
        UsbDevice targetDevice = usbManager.getDeviceList().get(address);
        if (targetDevice == null) {
            callback.onError("USB device not found at address: " + address);
            return;
        }

        if (usbManager.hasPermission(targetDevice)) {
            openUsbDevice(targetDevice, callback);
        } else {
            Intent intent = new Intent(ACTION_USB_PERMISSION);
            intent.setPackage(context.getPackageName());
            
            int pendingFlags = android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.S ? 
                    PendingIntent.FLAG_MUTABLE | PendingIntent.FLAG_UPDATE_CURRENT : PendingIntent.FLAG_UPDATE_CURRENT;
            PendingIntent permissionIntent = PendingIntent.getBroadcast(context, 0, intent, pendingFlags);
            
            BroadcastReceiver usbReceiver = new BroadcastReceiver() {
                public void onReceive(Context context, Intent intent) {
                    String action = intent.getAction();
                    if (ACTION_USB_PERMISSION.equals(action)) {
                        synchronized (this) {
                            UsbDevice device = (UsbDevice) intent.getParcelableExtra(UsbManager.EXTRA_DEVICE);
                            if (intent.getBooleanExtra(UsbManager.EXTRA_PERMISSION_GRANTED, false)) {
                                if (device != null) {
                                    openUsbDevice(device, callback);
                                }
                            } else {
                                callback.onError("USB permission denied by user");
                            }
                        }
                        context.unregisterReceiver(this);
                    }
                }
            };

            IntentFilter filter = new IntentFilter(ACTION_USB_PERMISSION);
            if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.TIRAMISU) {
                context.registerReceiver(usbReceiver, filter, Context.RECEIVER_NOT_EXPORTED);
            } else {
                context.registerReceiver(usbReceiver, filter);
            }
            
            usbManager.requestPermission(targetDevice, permissionIntent);
        }
    }

    private void openUsbDevice(UsbDevice device, HardwareTransport.ConnectCallback callback) {
        usbInterface = null;
        usbEndpointOut = null;

        for (int i = 0; i < device.getInterfaceCount(); i++) {
            UsbInterface iface = device.getInterface(i);
            UsbEndpoint tempOut = null;

            for (int k = 0; k < iface.getEndpointCount(); k++) {
                UsbEndpoint ep = iface.getEndpoint(k);
                if (ep.getType() == UsbConstants.USB_ENDPOINT_XFER_BULK && ep.getDirection() == UsbConstants.USB_DIR_OUT) {
                    tempOut = ep;
                }
            }
            
            if (tempOut != null) {
                usbInterface = iface;
                usbEndpointOut = tempOut;
                break;
            }
        }

        if (usbInterface == null || usbEndpointOut == null) {
            callback.onError("Could not find suitable USB bulk OUT endpoint");
            return;
        }

        usbConnection = usbManager.openDevice(device);
        if (usbConnection == null) {
            callback.onError("Failed to open USB connection");
            return;
        }

        usbConnection.claimInterface(usbInterface, true);
        callback.onSuccess();
    }

    @Override
    public void disconnect() {
        try { 
            if (usbConnection != null) {
                if (usbInterface != null) usbConnection.releaseInterface(usbInterface);
                usbConnection.close();
            }
        } catch (Exception ignored) {}
        usbConnection = null;
        usbEndpointOut = null;
        usbInterface = null;
    }

    @Override
    public void write(byte[] data, HardwareTransport.WriteCallback callback) {
        if (usbConnection == null || usbEndpointOut == null) {
            callback.onError("Not connected to USB device");
            return;
        }
        executor.submit(() -> {
            try {
                int transferred = usbConnection.bulkTransfer(usbEndpointOut, data, data.length, 5000);
                if (transferred < 0) {
                    throw new Exception("USB bulk transfer failed");
                }
                callback.onSuccess();
            } catch (Exception e) {
                callback.onError(e.getMessage() != null ? e.getMessage() : "Write failed");
                disconnect();
            }
        });
    }
}
