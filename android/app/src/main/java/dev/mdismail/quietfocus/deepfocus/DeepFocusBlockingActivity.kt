package dev.mdismail.quietfocus.deepfocus

import android.annotation.SuppressLint
import android.content.Intent
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.view.MotionEvent
import android.view.View
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.ScrollView
import android.widget.TextView
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import dev.mdismail.quietfocus.FocusNativeState
import dev.mdismail.quietfocus.MainActivity
import dev.mdismail.quietfocus.R
import java.util.Locale
import kotlin.math.ceil

class DeepFocusBlockingActivity : AppCompatActivity() {

    companion object {
        const val EXTRA_BLOCKED_PACKAGE = "extra_blocked_package"
        const val EXTRA_BLOCKED_APP_NAME = "extra_blocked_app_name"
        const val EXTRA_END_AT = "extra_end_at"
        const val EXTRA_STARTED_AT = "extra_started_at"
        const val EXTRA_MINUTES = "extra_minutes"
        const val EXTRA_LABEL = "extra_label"
        const val EXTRA_LOCK_POLICY = "extra_lock_policy"
        const val EXTRA_ATTEMPT_COUNT = "extra_attempt_count"

        private val MOTIVATIONAL_QUOTES = listOf(
            "One uninterrupted block builds real momentum.",
            "Protect the quiet minutes you already set aside.",
            "Almost every urge to switch passes within a few breaths.",
            "Finish this session first — distractions can wait.",
            "Small, calm blocks of focus compound faster than multitasking.",
        )

        private const val EMERGENCY_HOLD_MS = 5000L
    }

    private lateinit var policyBadge: TextView
    private lateinit var subtitleView: TextView
    private lateinit var taskLabelView: TextView
    private lateinit var countdownView: TextView
    private lateinit var blockedAppLabel: TextView
    private lateinit var motivationText: TextView
    private lateinit var attemptsText: TextView
    private lateinit var ringView: FocusBlockingRingView
    private lateinit var secondaryButton: Button
    private lateinit var emergencyPanel: LinearLayout
    private lateinit var emergencyHoldProgress: ProgressBar
    private lateinit var emergencyHoldButton: Button

    private val handler = Handler(Looper.getMainLooper())
    private var holdStartedAtMs = 0L
    private var isHoldingEmergency = false

    private var endAt: Long = 0L
    private var totalDurationMs: Long = 25 * 60000L
    private var lockPolicy: String = DeepFocusPreferences.POLICY_STANDARD

    private val tickRunnable = object : Runnable {
        override fun run() {
            updateCountdownUI()
            handler.postDelayed(this, 250L)
        }
    }

    private val holdRunnable = object : Runnable {
        override fun run() {
            if (!isHoldingEmergency) return
            val elapsed = System.currentTimeMillis() - holdStartedAtMs
            val pct = ((elapsed.toFloat() / EMERGENCY_HOLD_MS.toFloat()) * 100f).toInt().coerceIn(0, 100)
            val secsLeft = ceil(((EMERGENCY_HOLD_MS - elapsed).coerceAtLeast(0L)) / 1000.0).toInt().coerceAtLeast(1)
            emergencyHoldProgress.progress = pct
            emergencyHoldButton.text = "Hold to unlock (${secsLeft}s)..."
            if (elapsed >= EMERGENCY_HOLD_MS) {
                isHoldingEmergency = false
                DeepFocusManager.triggerEmergencyExit(applicationContext)
                openFocusHome()
                return
            }
            handler.postDelayed(this, 40L)
        }
    }

    @SuppressLint("ClickableViewAccessibility")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        setContentView(R.layout.activity_deep_focus_blocking)

        val rootScroll = findViewById<ScrollView>(R.id.df_root_scroll)
        if (rootScroll != null) {
            ViewCompat.setOnApplyWindowInsetsListener(rootScroll) { v, windowInsets ->
                val bars = windowInsets.getInsets(
                    WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
                )
                v.setPadding(bars.left, bars.top, bars.right, bars.bottom)
                WindowInsetsCompat.CONSUMED
            }
        }

        val contentContainer = findViewById<LinearLayout>(R.id.df_content_container)
        if (contentContainer != null) {
            val maxTabletPx = (480f * resources.displayMetrics.density).toInt()
            if (resources.displayMetrics.widthPixels > maxTabletPx) {
                contentContainer.layoutParams = contentContainer.layoutParams.apply {
                    width = maxTabletPx
                }
            }
        }

        policyBadge = findViewById(R.id.df_policy_badge)
        subtitleView = findViewById(R.id.df_subtitle)
        taskLabelView = findViewById(R.id.df_task_label)
        countdownView = findViewById(R.id.df_countdown_text)
        blockedAppLabel = findViewById(R.id.df_blocked_app_label)
        motivationText = findViewById(R.id.df_motivation_text)
        attemptsText = findViewById(R.id.df_attempts_text)
        ringView = findViewById(R.id.df_progress_ring)
        secondaryButton = findViewById(R.id.df_secondary_button)
        emergencyPanel = findViewById(R.id.df_emergency_panel)
        emergencyHoldProgress = findViewById(R.id.df_emergency_hold_progress)
        emergencyHoldButton = findViewById(R.id.df_emergency_hold_button)

        findViewById<Button>(R.id.df_return_button).setOnClickListener {
            openFocusHome()
        }

        findViewById<Button>(R.id.df_open_dialer_button).setOnClickListener {
            try {
                startActivity(Intent(Intent.ACTION_DIAL).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            } catch (_: Exception) {
                // Ignore if no dialer
            }
        }

        findViewById<Button>(R.id.df_open_accessibility_button).setOnClickListener {
            try {
                startActivity(
                    Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)
                        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                )
            } catch (_: Exception) {
                // Ignore if settings unavailable
            }
        }

        emergencyHoldButton.setOnTouchListener { view, event ->
            when (event.actionMasked) {
                MotionEvent.ACTION_DOWN -> {
                    isHoldingEmergency = true
                    holdStartedAtMs = System.currentTimeMillis()
                    emergencyHoldProgress.progress = 0
                    handler.removeCallbacks(holdRunnable)
                    handler.post(holdRunnable)
                    true
                }
                MotionEvent.ACTION_UP -> {
                    if (isHoldingEmergency && (System.currentTimeMillis() - holdStartedAtMs) < 300L) {
                        view.performClick()
                    }
                    cancelEmergencyHold()
                    true
                }
                MotionEvent.ACTION_CANCEL -> {
                    cancelEmergencyHold()
                    true
                }
                else -> false
            }
        }

        onBackPressedDispatcher.addCallback(
            this,
            object : OnBackPressedCallback(true) {
                override fun handleOnBackPressed() {
                    openFocusHome()
                }
            },
        )

        bindFromIntent(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        bindFromIntent(intent)
    }

    override fun onResume() {
        super.onResume()
        if (!DeepFocusManager.isBlockingCurrentlyActive(this)) {
            finish()
            return
        }
        handler.removeCallbacks(tickRunnable)
        handler.post(tickRunnable)
    }

    override fun onPause() {
        handler.removeCallbacks(tickRunnable)
        cancelEmergencyHold()
        super.onPause()
    }

    private fun cancelEmergencyHold() {
        isHoldingEmergency = false
        handler.removeCallbacks(holdRunnable)
        emergencyHoldProgress.progress = 0
        emergencyHoldButton.text = "Hold 5s for Emergency Exit"
    }

    private fun bindFromIntent(intent: Intent?) {
        val activeSession = DeepFocusPreferences.getActiveSession(this)
        val blockedAppName = intent?.getStringExtra(EXTRA_BLOCKED_APP_NAME)?.takeIf { it.isNotBlank() }
            ?: "Selected app"
        val label = intent?.getStringExtra(EXTRA_LABEL)?.takeIf { it.isNotBlank() }
            ?: activeSession.label.takeIf { it.isNotBlank() }
            ?: "Deep Focus session"
        val minutes = (intent?.getIntExtra(EXTRA_MINUTES, 0) ?: 0)
            .takeIf { it > 0 }
            ?: activeSession.minutes.coerceAtLeast(1)

        endAt = (intent?.getLongExtra(EXTRA_END_AT, 0L) ?: 0L)
            .takeIf { it > 0L }
            ?: FocusNativeState.getEndAt(this).takeIf { it > 0L }
            ?: activeSession.endAt

        totalDurationMs = (minutes * 60000L).coerceAtLeast(60000L)
        lockPolicy = DeepFocusPreferences.sanitizeLockPolicy(
            intent?.getStringExtra(EXTRA_LOCK_POLICY) ?: activeSession.lockPolicy
        )
        val attempts = (intent?.getIntExtra(EXTRA_ATTEMPT_COUNT, 0) ?: 0)
            .coerceAtLeast(activeSession.sessionAttemptsCount)

        taskLabelView.text = label
        subtitleView.text = "$blockedAppName was redirected by Focus while your timer runs."
        blockedAppLabel.text = "$blockedAppName · redirected"
        motivationText.text = MOTIVATIONAL_QUOTES[(attempts % MOTIVATIONAL_QUOTES.size).coerceAtLeast(0)]
        attemptsText.text = if (attempts == 1) {
            "1 distraction redirected this session"
        } else {
            "$attempts distractions redirected this session"
        }

        val isStrictEndLocked = lockPolicy == DeepFocusPreferences.POLICY_STRICT ||
            (lockPolicy == DeepFocusPreferences.POLICY_CUSTOM && !activeSession.customConfig.allowEndEarly)
        val allowEmergencyExit = lockPolicy == DeepFocusPreferences.POLICY_STRICT ||
            (lockPolicy == DeepFocusPreferences.POLICY_CUSTOM && activeSession.customConfig.allowEmergencyExit)

        policyBadge.text = when (lockPolicy) {
            DeepFocusPreferences.POLICY_STRICT -> "STRICT DEEP FOCUS"
            DeepFocusPreferences.POLICY_CUSTOM -> "CUSTOM DEEP FOCUS"
            else -> "DEEP FOCUS ACTIVE"
        }

        emergencyPanel.visibility = View.GONE
        if (isStrictEndLocked && allowEmergencyExit) {
            secondaryButton.text = "Strict Mode Lock · Emergency exit"
            secondaryButton.setOnClickListener {
                emergencyPanel.visibility = if (emergencyPanel.visibility == View.VISIBLE) {
                    View.GONE
                } else {
                    View.VISIBLE
                }
            }
        } else if (isStrictEndLocked) {
            secondaryButton.text = "Locked until timer completes"
            secondaryButton.setOnClickListener {
                openFocusHome()
            }
        } else {
            secondaryButton.text = "Adjust session in Focus"
            secondaryButton.setOnClickListener {
                openFocusHome()
            }
        }

        updateCountdownUI()
    }

    private fun updateCountdownUI() {
        if (!DeepFocusManager.isBlockingCurrentlyActive(this)) {
            finish()
            return
        }

        val nativeStatus = FocusNativeState.getStatus(this)
        val remaining = if (nativeStatus == "paused") {
            FocusNativeState.getLeftMs(this).coerceAtLeast(0L)
        } else {
            (endAt - System.currentTimeMillis()).coerceAtLeast(0L)
        }

        if (remaining <= 0L && nativeStatus != "paused") {
            finish()
            return
        }

        val totalSecs = ceil(remaining / 1000.0).toLong().coerceAtLeast(0L)
        val mins = totalSecs / 60L
        val secs = totalSecs % 60L
        countdownView.text = String.format(Locale.US, "%02d:%02d", mins, secs)

        val progress = (1f - (remaining.toFloat() / totalDurationMs.toFloat())).coerceIn(0f, 1f)
        ringView.setProgress(progress)
    }

    private fun openFocusHome() {
        val intent = Intent(this, MainActivity::class.java).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        }
        startActivity(intent)
        finish()
    }
}
