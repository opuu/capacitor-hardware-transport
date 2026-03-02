import Foundation

@objc public protocol Device {
    func getId() -> String
    func getType() -> String
    func connect(timeout: Int, completion: @escaping (String?) -> Void)
    func disconnect()
    func write(data: Data, completion: @escaping (String?) -> Void)
}
