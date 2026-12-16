package com.gzforge.cursusnativo

import android.content.Context
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraManager
import android.os.Build
import android.util.Base64
import expo.modules.kotlin.activityresult.AppContextActivityResultLauncher
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

class CursusNativoModule : Module() {
  private lateinit var guardarComo: AppContextActivityResultLauncher<PedidoGuardar, String>

  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("CursusNativo")

    AsyncFunction("pbkdf2") Coroutine { clave: String, sal: String, repeticiones: Int, largo: Int ->
      withContext(Dispatchers.Default) {
        Base64.encodeToString(
          pbkdf2(Base64.decode(clave, Base64.DEFAULT), Base64.decode(sal, Base64.DEFAULT), repeticiones, largo),
          Base64.NO_WRAP
        )
      }
    }

    // Abre "Guardar como". Devuelve "guardada" o "cancelada"; si no pudo escribir, falla.
    AsyncFunction("guardarComo") Coroutine { origen: String, nombre: String, tipo: String ->
      val resultado = guardarComo.launch(PedidoGuardar(origen, nombre, tipo))
      if (resultado.startsWith(ERROR)) {
        throw CodedException("ERR_GUARDAR_COMO", resultado.removePrefix(ERROR), null)
      }
      resultado
    }

    // Cuánto acerca como máximo la cámara trasera (1 = nada). No necesita permiso de cámara.
    Function("zoomMaximo") { zoomMaximo() }

    RegisterActivityContracts {
      // La copia del archivo se hace en el contrato: si Android cerró la pantalla de Cursus
      // mientras se elegía la carpeta, el archivo se guarda igual.
      guardarComo = registerForActivityResult(GuardarComoContract(this@CursusNativoModule)) { _, _ -> }
    }
  }

  private fun pbkdf2(clave: ByteArray, sal: ByteArray, repeticiones: Int, largo: Int): ByteArray {
    val mac = Mac.getInstance("HmacSHA256")
    mac.init(SecretKeySpec(clave, "HmacSHA256"))
    val salida = ByteArray(largo)
    var escrito = 0
    var bloque = 1
    while (escrito < largo) {
      mac.update(sal)
      mac.update(byteArrayOf((bloque ushr 24).toByte(), (bloque ushr 16).toByte(), (bloque ushr 8).toByte(), bloque.toByte()))
      var u = mac.doFinal()
      val t = u.copyOf()
      for (i in 1 until repeticiones) {
        u = mac.doFinal(u)
        for (j in t.indices) t[j] = (t[j].toInt() xor u[j].toInt()).toByte()
      }
      val n = minOf(t.size, largo - escrito)
      t.copyInto(salida, escrito, 0, n)
      escrito += n
      bloque++
    }
    return salida
  }

  private fun zoomMaximo(): Double {
    return try {
      val manager = context.getSystemService(Context.CAMERA_SERVICE) as CameraManager
      val trasera = manager.cameraIdList.firstOrNull {
        manager.getCameraCharacteristics(it).get(CameraCharacteristics.LENS_FACING) == CameraCharacteristics.LENS_FACING_BACK
      } ?: return 1.0
      val c = manager.getCameraCharacteristics(trasera)
      val rango = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) c.get(CameraCharacteristics.CONTROL_ZOOM_RATIO_RANGE)?.upper else null
      (rango ?: c.get(CameraCharacteristics.SCALER_AVAILABLE_MAX_DIGITAL_ZOOM) ?: 1f).toDouble()
    } catch (_: Exception) {
      1.0
    }
  }
}

internal const val ERROR = "error:"
