import Foundation
import Network

@objc public class TcpDeviceHandler: NSObject, Device {
    private var address: String
    private var port: Int
    private var tcpConnection: NWConnection?
    
    init(address: String, port: Int) {
        self.address = address
        self.port = port
        super.init()
    }
    
    public func getId() -> String {
        return address
    }
    
    public func getType() -> String {
        return "NETWORK"
    }
    
    public func connect(timeout: Int, completion: @escaping (String?) -> Void) {
        let host = NWEndpoint.Host(address)
        guard let portEndpoint = NWEndpoint.Port(rawValue: UInt16(port)) else {
            completion("Invalid port number")
            return
        }
        
        tcpConnection = NWConnection(host: host, port: portEndpoint, using: .tcp)
        
        var hasCompleted = false
        
        tcpConnection?.stateUpdateHandler = { [weak self] state in
            switch state {
            case .ready:
                if !hasCompleted {
                    hasCompleted = true
                    completion(nil)
                }
            case .failed(let error):
                if !hasCompleted {
                    hasCompleted = true
                    completion(error.localizedDescription)
                }
                self?.disconnect()
            default:
                break
            }
        }
        tcpConnection?.start(queue: .global(qos: .background))
    }
    
    public func disconnect() {
        tcpConnection?.cancel()
        tcpConnection = nil
    }
    
    public func write(data: Data, completion: @escaping (String?) -> Void) {
        guard let connection = tcpConnection else {
            completion("Not connected to TCP socket")
            return
        }
        
        connection.send(content: data, completion: .contentProcessed({ [weak self] error in
            if let error = error {
                completion(error.localizedDescription)
                self?.disconnect()
            } else {
                completion(nil)
            }
        }))
    }
}
