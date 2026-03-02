import Foundation
import Capacitor

@objc(HardwareTransportPlugin)
public class HardwareTransportPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "HardwareTransportPlugin"
    public let jsName = "HardwareTransport"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "checkPermissions", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestPermissions", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "discoverDevices", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "connect", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "disconnect", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "write", returnType: CAPPluginReturnPromise)
    ]
    private var implementation: HardwareTransport!
    private var activeAddress: String?

    override public func load() {
        implementation = HardwareTransport(plugin: self)
    }

    @objc override public func checkPermissions(_ call: CAPPluginCall) {
        call.resolve([
            "bluetooth": "granted",
            "usb": "granted",
            "network": "granted"
        ])
    }

    @objc override public func requestPermissions(_ call: CAPPluginCall) {
        call.resolve([
            "bluetooth": "granted",
            "usb": "granted",
            "network": "granted"
        ])
    }

    @objc func discoverDevices(_ call: CAPPluginCall) {
        guard let type = call.getString("type") else {
            call.reject("Must provide connection type (USB/BLUETOOTH/NETWORK)")
            return
        }

        let services = call.getArray("services", String.self)

        implementation.discoverDevices(type: type, services: services) { result, error in
            if let error = error {
                call.reject(error)
            } else if let result = result {
                call.resolve(["devices": result])
            }
        }
    }

    @objc func connect(_ call: CAPPluginCall) {
        guard let type = call.getString("type"), let address = call.getString("address") else {
            call.reject("Must provide type and address")
            return
        }
        let timeout = call.getInt("timeout") ?? 5000
        
        self.activeAddress = address

        implementation.connect(type: type, address: address, port: port, timeout: timeout) { error in
            if let error = error {
                call.reject(error)
            } else {
                call.resolve()
            }
        }
    }

    @objc func disconnect(_ call: CAPPluginCall) {
        if let address = self.activeAddress {
            implementation.disconnect(address: address)
            self.activeAddress = nil
        } else {
            implementation.disconnectAll()
        }
        call.resolve()
    }

    @objc func write(_ call: CAPPluginCall) {
        guard let data = call.getString("data") else {
            call.reject("Must provide base64 data")
            return
        }
        
        let address = call.getString("address") ?? self.activeAddress
        guard let validAddress = address else {
            call.reject("No active connection address found to write to")
            return
        }

        implementation.write(address: validAddress, base64Data: data) { error in
            if let error = error {
                call.reject(error)
            } else {
                call.resolve()
            }
        }
    }

    public func fireDisconnectedEvent(deviceId: String) {
        notifyListeners("deviceDisconnected", data: ["type": "HARDWARE", "address": deviceId])
    }
}
