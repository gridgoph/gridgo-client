package ph.gridgo.picker

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.provider.OpenableColumns
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import kotlin.concurrent.thread

private typealias Answer = Map<String, Any>

// Android restores the private activity's launch intent, including the attempt
// id, even when the requesting JS runtime and its promise no longer exist.
private object Results {
  var waiting: Pair<String, Promise>? = null
  var returned: Pair<String, Answer>? = null

  fun deliver(id: String, answer: Answer) {
    val request = waiting
    if (request?.first == id) {
      waiting = null
      request.second.resolve(answer)
    } else {
      returned = id to answer
    }
  }
}

class GridgoPickerModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("GridgoPicker")

    AsyncFunction("pick") { id: String, types: List<String>, limit: Int, promise: Promise ->
      val activity = appContext.throwingActivity
      val intent = Intent(activity, PickerActivity::class.java)
        .putExtra("attempt", id)
        .putExtra("types", types.toTypedArray())
        .putExtra("limit", limit)
      Results.returned = null
      activity.startActivity(intent)
      Results.waiting = id to promise
    }.runOnQueue(expo.modules.kotlin.functions.Queues.MAIN)

    AsyncFunction("takeResult") { id: String ->
      val returned = Results.returned
      Results.returned = null
      returned?.takeIf { it.first == id }?.second
    }.runOnQueue(expo.modules.kotlin.functions.Queues.MAIN)

    OnDestroy { Results.waiting = null }
  }
}

class PickerActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    // A restored activity is already waiting for the system's answer.
    if (savedInstanceState != null) return
    val picker = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
      addCategory(Intent.CATEGORY_OPENABLE)
      type = "*/*"
      putExtra(Intent.EXTRA_MIME_TYPES, this@PickerActivity.intent.getStringArrayExtra("types"))
      putExtra(Intent.EXTRA_ALLOW_MULTIPLE, limit > 1)
    }
    try {
      startActivityForResult(picker, 1)
    } catch (_: Exception) {
      complete(mapOf("failed" to true))
    }
  }

  private val limit get() = intent.getIntExtra("limit", 1)

  override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
    super.onActivityResult(requestCode, resultCode, data)
    if (resultCode != RESULT_OK || data == null) {
      complete(mapOf("canceled" to true))
      return
    }
    // Keep the URI grant alive through the copy. Stream off the UI thread,
    // never put document bytes in a Bundle or send them across the JS bridge.
    thread {
      val answer = try {
        val clip = data.clipData
        val assets = if (clip != null) {
          List(minOf(clip.itemCount, limit)) { cache(clip.getItemAt(it).uri) }
        } else {
          listOf(cache(requireNotNull(data.data)))
        }
        mapOf("canceled" to false, "assets" to assets)
      } catch (_: Exception) {
        mapOf("failed" to true)
      }
      runOnUiThread { complete(answer) }
    }
  }

  private fun complete(answer: Answer) {
    Results.deliver(requireNotNull(intent.getStringExtra("attempt")), answer)
    finish()
  }

  private fun cache(uri: Uri): Map<String, Any?> {
    require(uri.scheme == "content")
    val name = contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use {
      if (it.moveToFirst()) it.getString(0) else null
    } ?: "document"
    val file = File.createTempFile("pick", null, cacheDir)
    try {
      requireNotNull(contentResolver.openInputStream(uri)).use { input ->
        file.outputStream().use { output -> input.copyTo(output) }
      }
    } catch (e: Exception) {
      file.delete()
      throw e
    }
    return mapOf("uri" to Uri.fromFile(file).toString(), "name" to name,
      "size" to file.length(), "mimeType" to contentResolver.getType(uri))
  }
}
