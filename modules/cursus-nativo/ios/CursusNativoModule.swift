import CommonCrypto
import ExpoModulesCore

public class CursusNativoModule: Module {
  public func definition() -> ModuleDefinition {
    Name("CursusNativo")

    AsyncFunction("pbkdf2") { (clave: String, sal: String, repeticiones: Int, largo: Int) -> String in
      guard let c = Data(base64Encoded: clave), let s = Data(base64Encoded: sal), !c.isEmpty, repeticiones > 0, largo > 0 else {
        throw ClaveInvalidaException()
      }
      let claveBytes = c.map { Int8(bitPattern: $0) }
      let salBytes = [UInt8](s)
      var salida = [UInt8](repeating: 0, count: largo)
      let estado = CCKeyDerivationPBKDF(
        CCPBKDFAlgorithm(kCCPBKDF2), claveBytes, claveBytes.count, salBytes, salBytes.count,
        CCPseudoRandomAlgorithm(kCCPRFHmacAlgSHA256), UInt32(repeticiones), &salida, largo
      )
      guard estado == kCCSuccess else { throw ClaveInvalidaException() }
      return Data(salida).base64EncodedString()
    }
  }
}

internal final class ClaveInvalidaException: Exception {
  override var reason: String { "No se pudo derivar la clave" }
}
