package com.gzforge.cursusnativo

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.net.Uri
import expo.modules.kotlin.activityresult.AppContextActivityResultContract
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.providers.AppContextProvider
import java.io.File
import java.io.Serializable

/** `origen` es una ruta file:// de la app, no el contenido: así el pedido sobrevive si Android recrea la pantalla. */
internal data class PedidoGuardar(val origen: String, val nombre: String, val tipo: String) : Serializable

internal class GuardarComoContract(
  private val proveedor: AppContextProvider
) : AppContextActivityResultContract<PedidoGuardar, String> {
  override fun createIntent(context: Context, input: PedidoGuardar): Intent =
    Intent(Intent.ACTION_CREATE_DOCUMENT)
      .addCategory(Intent.CATEGORY_OPENABLE)
      .setType(input.tipo)
      .putExtra(Intent.EXTRA_TITLE, input.nombre)

  override fun parseResult(input: PedidoGuardar, resultCode: Int, intent: Intent?): String {
    val destino = intent?.data
    if (resultCode != Activity.RESULT_OK || destino == null) return "cancelada"
    return try {
      val context = proveedor.appContext.reactContext ?: throw Exceptions.ReactContextLost()
      val origen = File(requireNotNull(Uri.parse(input.origen).path))
      // "wt" vacía el archivo si se eligió reemplazar uno existente más largo.
      val salida = context.contentResolver.openOutputStream(destino, "wt")
        ?: return ERROR + "No se pudo abrir el destino"
      salida.use { s -> origen.inputStream().use { it.copyTo(s) } }
      "guardada"
    } catch (e: Exception) {
      ERROR + (e.message ?: e.javaClass.simpleName)
    }
  }
}
