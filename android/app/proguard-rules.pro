# Keep Capacitor bridge, custom native plugins, and Reflection annotations
-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod,SourceFile,LineNumberTable
-keep class dev.mdismail.quietfocus.** { *; }
-keepclassmembers class dev.mdismail.quietfocus.** {
    @com.getcapacitor.PluginMethod public *;
    @android.webkit.JavascriptInterface public *;
}
-keep @com.getcapacitor.annotation.CapacitorPlugin class * {
    *;
}
