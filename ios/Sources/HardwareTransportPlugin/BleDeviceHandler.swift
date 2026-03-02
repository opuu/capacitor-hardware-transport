import Foundation
import CoreBluetooth

@objc public class BleDeviceHandler: NSObject, Device, CBPeripheralDelegate {
    private var address: String
    private var centralManager: CBCentralManager
    private var peripheral: CBPeripheral?
    private var writeCharacteristic: CBCharacteristic?
    private var connectCompletion: ((String?) -> Void)?
    
    init(address: String, centralManager: CBCentralManager) {
        self.address = address
        self.centralManager = centralManager
        super.init()
    }
    
    public func getId() -> String {
        return address
    }
    
    public func getType() -> String {
        return "BLUETOOTH"
    }
    
    public func connect(timeout: Int, completion: @escaping (String?) -> Void) {
        guard let uuid = UUID(uuidString: address) else {
            completion("Invalid Bluetooth UUID")
            return
        }
        
        self.connectCompletion = completion
        
        let knownPeripherals = centralManager.retrievePeripherals(withIdentifiers: [uuid])
        if let peripheral = knownPeripherals.first {
            self.peripheral = peripheral
            self.peripheral?.delegate = self
            self.centralManager.connect(peripheral, options: nil)
        } else {
            completion("Bluetooth peripheral not found. Must discover first.")
            self.connectCompletion = nil
        }
    }
    
    public func disconnect() {
        if let p = peripheral {
            centralManager.cancelPeripheralConnection(p)
        }
        peripheral = nil
        writeCharacteristic = nil
    }
    
    public func write(data: Data, completion: @escaping (String?) -> Void) {
        guard let p = peripheral, let writeChar = writeCharacteristic else {
            completion("Not connected or characteristic missing")
            return
        }
        
        let writeType: CBCharacteristicWriteType = writeChar.properties.contains(.writeWithoutResponse) ? .withoutResponse : .withResponse
        
        // Chunk writes based on MTU (fallback to 20 bytes)
        let mtu = p.maximumWriteValueLength(for: writeType)
        let chunkSize = mtu > 0 ? mtu : 20
        
        DispatchQueue.global(qos: .userInitiated).async {
            var offset = 0
            while offset < data.count {
                let chunkLength = min(chunkSize, data.count - offset)
                let chunk = data.subdata(in: offset..<(offset + chunkLength))
                p.writeValue(chunk, for: writeChar, type: writeType)
                offset += chunkLength
                Thread.sleep(forTimeInterval: 0.01) // Basic flow control
            }
            
            DispatchQueue.main.async {
                completion(nil)
            }
        }
    }

    // Pass this call from central manager delegate down to the handler when connected
    public func handleConnected() {
        // Passing nil discovers all services, which makes this generic for any hardware peripheral
        peripheral?.discoverServices(nil)
    }

    // MARK: - CBPeripheralDelegate
    
    public func peripheral(_ peripheral: CBPeripheral, didDiscoverServices error: Error?) {
        guard error == nil else {
            if let completion = connectCompletion {
                completion(error?.localizedDescription)
                connectCompletion = nil
            }
            return
        }
        
        guard let services = peripheral.services else { return }
        for service in services {
            peripheral.discoverCharacteristics(nil, for: service)
        }
    }
    
    public func peripheral(_ peripheral: CBPeripheral, didDiscoverCharacteristicsFor service: CBService, error: Error?) {
        guard error == nil, let characteristics = service.characteristics else { return }
        
        for char in characteristics {
            if char.properties.contains(.write) || char.properties.contains(.writeWithoutResponse) {
                if writeCharacteristic == nil {
                    writeCharacteristic = char
                }
            }
        }
        
        if writeCharacteristic != nil {
            if let completion = connectCompletion {
                completion(nil)
                connectCompletion = nil
            }
        }
    }
}
