package rocks.opu.htransport;

import java.io.OutputStream;
import java.net.Socket;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class TcpDevice implements Device {

    private String address;
    private int port;
    private Socket networkSocket;
    private OutputStream networkOut;
    private ExecutorService executor = Executors.newSingleThreadExecutor();

    public TcpDevice(String address, int port) {
        this.address = address;
        this.port = port;
    }

    @Override
    public String getId() {
        return address;
    }

    @Override
    public String getType() {
        return "NETWORK";
    }

    @Override
    public void connect(int timeout, HardwareTransport.ConnectCallback callback) {
        executor.submit(() -> {
            try {
                networkSocket = new Socket();
                networkSocket.connect(new java.net.InetSocketAddress(address, port), timeout);
                networkOut = networkSocket.getOutputStream();
                callback.onSuccess();
            } catch (Exception e) {
                callback.onError(e.getMessage() != null ? e.getMessage() : "TCP Connection failed");
            }
        });
    }

    @Override
    public void disconnect() {
        try {
            if (networkSocket != null) networkSocket.close();
        } catch (Exception ignored) {}
        try {
            if (networkOut != null) networkOut.close();
        } catch (Exception ignored) {}
        networkSocket = null;
        networkOut = null;
    }

    @Override
    public void write(byte[] data, HardwareTransport.WriteCallback callback) {
        if (networkOut == null) {
            callback.onError("Not connected to TCP socket");
            return;
        }
        executor.submit(() -> {
            try {
                networkOut.write(data);
                networkOut.flush();
                callback.onSuccess();
            } catch (Exception e) {
                callback.onError(e.getMessage() != null ? e.getMessage() : "Write failed");
                disconnect();
            }
        });
    }
}
