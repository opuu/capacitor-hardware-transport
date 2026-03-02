package rocks.opu.htransport;

public interface Device {
    String getId();
    String getType();
    void connect(int timeout, HardwareTransport.ConnectCallback callback);
    void disconnect();
    void write(byte[] data, HardwareTransport.WriteCallback callback);
}
