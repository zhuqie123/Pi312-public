#!/bin/bash
set -euo pipefail
export PATH="$ANDROID_HOME/emulator:$ANDROID_HOME/platform-tools:$ANDROID_HOME/cmdline-tools/latest/bin:$PATH"
image='system-images;android-35;google_apis;x86_64'
sdkmanager "$image" 'emulator' >/dev/null
export ANDROID_AVD_HOME="$RUNNER_TEMP/avd"
mkdir -p "$ANDROID_AVD_HOME"
folder="$ANDROID_AVD_HOME/yanpi.avd"
echo no | avdmanager create avd -n yanpi -k "$image" -d pixel_6 -p "$folder"
test -f "$folder/config.ini"
# Some tools now place the index in the XDG config directory, unlike the emulator.
if [[ ! -f "$ANDROID_AVD_HOME/yanpi.ini" ]]; then
  printf 'avd.ini.encoding=UTF-8\npath=%s\ntarget=android-35\n' "$folder" > "$ANDROID_AVD_HOME/yanpi.ini"
fi
emulator -list-avds | grep -x yanpi
if [[ ! -w /dev/kvm ]]; then sudo setfacl -m "u:$(whoami):rw" /dev/kvm; fi
emulator -avd yanpi -no-window -noaudio -no-boot-anim -gpu swiftshader_indirect -no-snapshot -no-metrics > "$RUNNER_TEMP/device.log" 2>&1 &
pid=$!
trap 'kill "$pid" 2>/dev/null || true' EXIT
timeout 60 adb wait-for-device || { tail -30 "$RUNNER_TEMP/device.log"; exit 1; }
for n in {1..120}; do
  if [[ "$(adb shell getprop sys.boot_completed | tr -d '\r')" == 1 ]]; then break; fi
  sleep 2
done
adb shell input keyevent 82
adb shell wm size 720x1600
adb shell wm density 320
sleep 8
adb install out/YanPi-Android-preview.apk
adb shell svc wifi disable
adb shell svc data disable
adb shell am start -W -n com.zhuqie123.yanpi.preview/.MainActivity
for n in {1..15}; do
  sleep 2
  adb shell uiautomator dump /sdcard/yanpi.xml >/dev/null || continue
  adb exec-out cat /sdcard/yanpi.xml > "$RUNNER_TEMP/device.xml"
  # If the system launcher was still booting, let it finish. Never dismiss an app failure.
  if grep -q "Pixel Launcher isn't responding" "$RUNNER_TEMP/device.xml"; then
    python3 - "$RUNNER_TEMP/device.xml" <<'PYWAIT'
import re, subprocess, sys, xml.etree.ElementTree as ET
wait = ET.parse(sys.argv[1]).find(".//node[@resource-id='android:id/aerr_wait']")
x, y, r, b = map(int,re.findall(r'\d+', wait.attrib["bounds"]))
subprocess.run(["adb","shell","input","tap",str((x+r)//2),str((y+b)//2)],check=True)
PYWAIT
    continue
  fi
  grep -q '继续阅读' "$RUNNER_TEMP/device.xml" && break
done
# Accessibility nodes can be ready before WebView finishes drawing the artwork.
sleep 2
adb exec-out screencap -p > "$RUNNER_TEMP/Android.png"
adb logcat -d -s AndroidRuntime:E chromium:E | tail -25
adb shell pidof com.zhuqie123.yanpi.preview
grep -q '继续阅读' "$RUNNER_TEMP/device.xml"
grep -q '复试' "$RUNNER_TEMP/device.xml"
echo 'Android: installed, launched offline and rendered the study library and interview navigation'
