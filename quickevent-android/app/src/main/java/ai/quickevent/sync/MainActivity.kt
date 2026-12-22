package ai.quickevent.sync

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.view.ViewGroup
import android.widget.ArrayAdapter
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.Spinner
import android.widget.TextView
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.util.concurrent.Executors

class MainActivity : Activity() {
    private val client = OkHttpClient()
    private val executor = Executors.newSingleThreadExecutor()
    private lateinit var serverInput: EditText
    private lateinit var tokenInput: EditText
    private lateinit var albumPicker: Spinner
    private lateinit var status: TextView
    private var paired = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(36, 40, 36, 32)
            layoutParams = ViewGroup.LayoutParams(-1, -1)
        }
        root.addView(TextView(this).apply {
            text = "QuickEvent Sync"
            textSize = 26f
        })
        root.addView(TextView(this).apply {
            text = "Pair with an expiring photographer link to view your event albums."
            textSize = 15f
            setPadding(0, 8, 0, 18)
        })

        serverInput = EditText(this).apply {
            hint = "QuickEvent server URL (https://...)"
            setSingleLine(true)
            setText("https://")
        }
        tokenInput = EditText(this).apply {
            hint = "Photographer QR link or token"
            setSingleLine(true)
        }
        root.addView(serverInput)
        root.addView(tokenInput)

        val pairButton = Button(this).apply {
            text = "Pair Photographer QR"
            setOnClickListener { pair() }
        }
        root.addView(pairButton)
        albumPicker = Spinner(this)
        root.addView(albumPicker)

        root.addView(Button(this).apply {
            text = "Open Phone Camera"
            setOnClickListener {
                try {
                    startActivity(Intent("android.media.action.IMAGE_CAPTURE"))
                } catch (_: Exception) {
                    status.text = "No camera app is available on this device."
                }
            }
        })
        status = TextView(this).apply {
            text = "Auto Sync is unavailable in this build. Use the QuickEvent website upload page to send photos to Drive."
            textSize = 14f
            setPadding(0, 18, 0, 0)
        }
        root.addView(status)
        setContentView(root)
    }

    private fun pair() {
        val base = serverInput.text.toString().trim().trimEnd('/')
        val rawToken = tokenInput.text.toString().trim()
        if (!base.startsWith("https://")) {
            status.text = "Enter the HTTPS address of the QuickEvent server."
            return
        }
        val token = if (rawToken.startsWith("http://") || rawToken.startsWith("https://")) {
            Uri.parse(rawToken).getQueryParameter("token") ?: rawToken
        } else rawToken
        if (token.isBlank()) {
            status.text = "Paste the photographer QR link or its token first."
            return
        }
        status.text = "Checking photographer access…"
        executor.execute {
            try {
                val body = JSONObject().put("token", token)
                val requestBody = body.toString().toRequestBody("application/json; charset=utf-8".toMediaType())
                val request = Request.Builder()
                    .url("$base/quickevent/api/photographer/pair")
                    .post(requestBody)
                    .build()
                client.newCall(request).execute().use { response ->
                    val result = JSONObject(response.body?.string() ?: "{}")
                    if (!response.isSuccessful) throw IllegalStateException(result.optString("error", "Pairing was rejected"))
                    val albums = result.getJSONArray("albums")
                    val ids = mutableListOf<String>()
                    val names = mutableListOf<String>()
                    for (index in 0 until albums.length()) {
                        val album = albums.getJSONObject(index)
                        ids.add(album.getString("id"))
                        names.add(album.getString("name"))
                    }
                    val eventName = result.getJSONObject("event").optString("name", "Wedding")
                    runOnUiThread {
                        paired = true
                        albumPicker.adapter = ArrayAdapter(this, android.R.layout.simple_spinner_dropdown_item, names)
                        status.text = "Paired with $eventName. Auto Sync is not available in this build; use the website uploader."
                    }
                }
            } catch (error: Exception) {
                runOnUiThread { status.text = error.message ?: "Unable to pair with QuickEvent." }
            }
        }
    }

    override fun onDestroy() {
        executor.shutdownNow()
        super.onDestroy()
    }
}
