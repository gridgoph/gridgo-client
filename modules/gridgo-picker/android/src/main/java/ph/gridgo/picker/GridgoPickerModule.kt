package ph.gridgo.picker

import android.app.Activity
import android.content.res.Configuration
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.window.OnBackInvokedDispatcher
import android.provider.OpenableColumns
import android.view.Gravity
import android.widget.FrameLayout
import android.widget.ProgressBar
import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.util.concurrent.CopyOnWriteArrayList
import kotlin.concurrent.thread

private typealias Answer = Map<String, Any>
private val canceled = mapOf("canceled" to true)
private const val MAX_BYTES = 128L * 1024 * 1024
private const val MAX_AGE_MS = 30 * 60 * 1000L // PICKER_RESUME_MAX_MS
private val Context.pickerDir get() = File(cacheDir, "gridgo-picker")

// All handoffs run on the main thread. Only the activity's launch intent
// survives a killed process, so its id must also identify a cold return.
private object Results {
  @Volatile var activeId: String? = null
  var waiting: Promise? = null
  var returned: Pair<String, Answer>? = null

  fun clear() {
    waiting?.resolve(canceled)
    waiting = null
    returned = null
    activeId = null
  }

  fun deliver(id: String, answer: Answer) {
    if (activeId != id) return
    val request = waiting
    waiting = null
    activeId = null
    if (request != null) request.resolve(answer) else returned = id to answer
  }
}

class GridgoPickerModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("GridgoPicker")

    AsyncFunction("pick") { id: String, types: List<String>, limit: Int, promise: Promise ->
      val activity = appContext.throwingActivity
      val intent = Intent(activity, PickerActivity::class.java)
        .putExtra("attempt", id)
        .putExtra("night", activity.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK == Configuration.UI_MODE_NIGHT_YES)
        .putExtra("types", types.toTypedArray())
        .putExtra("limit", limit)
      Results.clear()
      val cutoff = System.currentTimeMillis() - MAX_AGE_MS
      activity.pickerDir.listFiles()?.forEach { if (it.lastModified() < cutoff) it.delete() }
      activity.startActivity(intent)
      Results.activeId = id
      Results.waiting = promise
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("takeResult") { id: String ->
      val returned = Results.returned
      Results.returned = null
      returned?.takeIf { it.first == id }?.second
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("clearPending") {
      Results.clear()
      appContext.reactContext?.pickerDir?.listFiles()?.forEach { it.delete() }
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("discard") { uri: String ->
      val dir = appContext.reactContext?.pickerDir ?: return@AsyncFunction
      val path = Uri.parse(uri).path ?: return@AsyncFunction
      val file = File(path)
      if (file.parentFile == dir && file.name.matches(Regex("pick-?[0-9]+[.]tmp"))) file.delete()
    }

    OnDestroy {
      Results.waiting?.resolve(canceled)
      Results.waiting = null
    }
  }
}

class PickerActivity : Activity() {
  private val attempt get() = intent.getStringExtra("attempt")
  private val limit get() = intent.getIntExtra("limit", 1).coerceAtLeast(1)
  private val copies = CopyOnWriteArrayList<File>()
  private var worker: Thread? = null
  @Volatile private var completed = false

  override fun onCreate(savedInstanceState: Bundle?) {
    // Use the calling app's theme even on a cold return before JS starts.
    if (!intent.getBooleanExtra("night", true)) setTheme(android.R.style.Theme_Material_Light_NoActionBar)
    super.onCreate(savedInstanceState)
    val id = attempt ?: return finish()
    if (Results.activeId == null && Results.returned == null) Results.activeId = id
    if (Build.VERSION.SDK_INT >= 33) {
      onBackInvokedDispatcher.registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT) { complete(canceled) }
    }
    if (savedInstanceState != null) {
      // Android redelivers the picker answer, but never an interrupted copy.
      if (savedInstanceState.getBoolean("copying")) complete(canceled)
      return
    }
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

  @Suppress("OVERRIDE_DEPRECATION")
  override fun onBackPressed() = complete(canceled)

  override fun onSaveInstanceState(outState: Bundle) {
    outState.putBoolean("copying", worker != null || completed)
    super.onSaveInstanceState(outState)
  }

  override fun onDestroy() {
    // Destruction behind DocumentsUI is normal. A copy, however, belongs
    // only to this instance and cannot finish on a replacement activity.
    if (!completed && (isFinishing || worker != null)) complete(canceled)
    super.onDestroy()
  }

  override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
    super.onActivityResult(requestCode, resultCode, data)
    if (resultCode != RESULT_OK || data == null || attempt != Results.activeId) {
      complete(canceled)
      return
    }
    setContentView(FrameLayout(this).apply {
      addView(ProgressBar(context), FrameLayout.LayoutParams(-2, -2, Gravity.CENTER))
    })
    worker = thread {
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
      runOnUiThread {
        if (completed || isFinishing || isDestroyed) copies.forEach { it.delete() }
        else complete(answer)
      }
    }
  }

  private fun complete(answer: Answer) {
    if (completed) return
    completed = true
    worker?.interrupt()
    if ("assets" !in answer || attempt != Results.activeId) copies.forEach { it.delete() }
    attempt?.let { Results.deliver(it, answer) }
    if (!isFinishing && !isDestroyed && !isChangingConfigurations) finish()
  }

  private fun cache(uri: Uri): Map<String, Any?> {
    require(uri.scheme == "content")
    val name = runCatching {
      contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use {
        if (it.moveToFirst()) it.getString(0) else null
      }
    }.getOrNull() ?: "document"
    check(!completed && attempt == Results.activeId)
    val file = File.createTempFile("pick", null, pickerDir.apply { mkdirs() })
    copies.add(file)
    check(!completed && attempt == Results.activeId)
    requireNotNull(contentResolver.openInputStream(uri)).use { input ->
      file.outputStream().use { output ->
        val buffer = ByteArray(64 * 1024)
        var size = 0L
        while (!completed) {
          val count = input.read(buffer)
          if (count < 0) break
          size += count
          check(size <= MAX_BYTES && !completed && attempt == Results.activeId)
          output.write(buffer, 0, count)
        }
      }
    }
    return mapOf("uri" to Uri.fromFile(file).toString(), "name" to name,
      "size" to file.length(), "mimeType" to contentResolver.getType(uri))
  }
}
