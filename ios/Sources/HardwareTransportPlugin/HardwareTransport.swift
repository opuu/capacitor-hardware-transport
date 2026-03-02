import Foundation
import CoreBluetooth

@objc public class HardwareTransport: NSObject, CBCentralManagerDelegate {
    private weak var plugin: HardwareTransportPlugin?
    
    // Concurrent device dictionary
    private var activeDevices: [String: Device] = [:]
    
    private var centralManager: CBCentralManager!
    private var discoveredPeripherals: [UUID: CBPeripheral] = [:]
    
    private var discoverCompletion: (([[String: Any]]?, String?) -> Void)?
    
    init(plugin: HardwareTransportPlugin) {
        self.plugin = plugin
        super.init()
        self.centralManager = CBCentralManager(delegate: self, queue: nil)
    }
    
    public func discoverDevices(type: String, services: [String]?, completion: @escaping ([[String: Any]]?, String?) -> Void) {
        if type == "NETWORK" {
            completion([], nil)
        } else if type == "BLUETOOTH" {
            if centralManager.state != .poweredOn {
                completion(nil, "Bluetooth is not powered on")
                return
            }
            self.discoveredPeripherals.removeAll()
            self.discoverCompletion = completion
            
            var cbuuids: [CBUUID]? = nil
            if let svc = services, !svc.isEmpty {
                cbuuids = svc.map { CBUUID(string: $0) }
            }
            
            // Scanning with cbuuids discovers specific services if provided, else all peripherals
            centralManager.scanForPeripherals(withServices: cbuuids, options: [CBCentralManagerScanOptionAllowDuplicatesKey: false])
            
            DispatchQueue.main.asyncAfter(deadline: .now() + 3.0) { [weak self] in
                guard let self = self else { return }
                self.centralManager.stopScan()
                
                var results: [[String: Any]] = []
                for (uuid, peripheral) in self.discoveredPeripherals {
                    results.append([
                        "name": peripheral.name ?? "Unknown Device",
                        "address": uuid.uuidString
                    ])
                }
                
                if let discoverComp = self.discoverCompletion {
                    discoverComp(results, nil)
                    self.discoverCompletion = nil
                }
            }
        } else if type == "USB" {
            completion(nil, "USB is unsupported on iOS without MFi ExternalAccessory hardware.")
        } else {
            completion(nil, "Unknown type")
        }
    }
    
    public func connect(type: String, address: String, port: Int, timeout: Int, completion: @escaping (String?) -> Void) {
        var deviceHandler: Device
        
        if type == "NETWORK" {
            deviceHandler = TcpDeviceHandler(address: address, port: port)
        } else if type == "BLUETOOTH" {
            deviceHandler = BleDeviceHandler(address: address, centralManager: centralManager)
        } else {
            completion("Unsupported connection type on iOS: \(type)")
            return
        }
        
        // Disconnect existing before reconnecting
        disconnect(address: deviceHandler.getId())
        
        deviceHandler.connect(timeout: timeout) { [weak self] error in
            if let err = error {
                completion(err)
            } else {
                self?.activeDevices[deviceHandler.getId()] = deviceHandler
                completion(nil)
            }
        }
    }
    
    public func disconnect(address: String) {
        if let device = activeDevices.removeValue(forKey: address) {
            device.disconnect()
            plugin?.fireDisconnectedEvent(deviceId: address)
        }
    }
    
    public func disconnectAll() {
        for (address, device) in activeDevices {
            device.disconnect()
            plugin?.fireDisconnectedEvent(deviceId: address)
        }
        activeDevices.removeAll()
    }
    
    public func write(address: String, base64Data: String, completion: @escaping (String?) -> Void) {
        guard let device = activeDevices[address] else {
            completion("No active connection for address: \(address)")
            return
        }
        
        guard let data = Data(base64Encoded: base64Data) else {
            completion("Invalid base64 string")
            return
        }
        
        device.write(data: data) { [weak self] error in
            if let err = error {
                completion(err)
                // Drop connection on failure natively
                self?.disconnect(address: address)
            } else {
                completion(nil)
            }
        }
    }
    
    // MARK: - CoreBluetooth Delegates
    
    public func centralManagerDidUpdateState(_ central: CBCentralManager) {
        // Required delegate method
    }
    
    public func centralManager(_ central: CBCentralManager, didDiscover peripheral: CBPeripheral, advertisementData: [String : Any], rssi RSSI: NSNumber) {
        discoveredPeripherals[peripheral.identifier] = peripheral
    }
    
    public func centralManager(_ central: CBCentralManager, didConnect peripheral: CBPeripheral) {
        // Forward to the specific device handler
        if let handler = activeDevices[peripheral.identifier.uuidString] as? BleDeviceHandler {
            handler.handleConnected()
        }
    }
    
    public func centralManager(_ central: CBCentralManager, didFailToConnect peripheral: CBPeripheral, error: Error?) {
        // The handler's connect completion should ideally handle this, but can clean up here if needed
    }
    
    public func centralManager(_ central: CBCentralManager, didDisconnectPeripheral peripheral: CBPeripheral, error: Error?) {
        let address = peripheral.identifier.uuidString
        if let _ = activeDevices[address] {
            activeDevices.removeValue(forKey: address)
            plugin?.fireDisconnectedEvent(deviceId: address)
        }
    }
}
