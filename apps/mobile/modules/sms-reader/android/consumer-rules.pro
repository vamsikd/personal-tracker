# Keep Personal Tracker first-party Expo SMS reader module, BroadcastReceiver, and Worker under R8.
-keep class com.vamsikd.personaltracker.smsreader.** { *; }

# Keep WorkManager, Room, and AndroidX Startup reflective constructors under R8 Full Mode.
# Without explicit <init>() rules, R8 strips WorkDatabase_Impl.<init>() and crashes
# InitializationProvider immediately on release APK launch.
-keep class * extends androidx.room.RoomDatabase {
  <init>();
}
-keep class androidx.work.impl.WorkDatabase_Impl { *; }
-keep class * extends androidx.work.ListenableWorker {
  public <init>(android.content.Context, androidx.work.WorkerParameters);
}
-keep class * extends androidx.work.InputMerger {
  <init>();
}
-keep class androidx.work.WorkManagerInitializer { *; }
-keep class * extends androidx.startup.Initializer {
  <init>();
}
