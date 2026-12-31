# Idle Shutdown

Give your AI agents instructions before bed. Arm Idle Shutdown and it powers off the computer 5 minutes after they stop working.

Works with Copilot chat, Claude Code, OpenCode, Codex, Gemini CLI and other agents on Linux, Windows and macOS.

Localised into 15 UI languages: Български, 简体中文, 繁體中文, Čeština, Deutsch, Español, Français, Magyar, Italiano, 日本語, 한국어, Polski, Português (Brasil), Türkçe, Українська.

![Idle Shutdown watching a working session](https://raw.githubusercontent.com/20240816/idle-shutdown-vscode/main/docs/screenshots/panel-watching.png)

![Idle Shutdown all quiet with expanded history](https://raw.githubusercontent.com/20240816/idle-shutdown-vscode/main/docs/screenshots/panel-history.png)

## Use it

1. Hover **Auto-off** in the bottom-right status bar.
2. Click **Arm shutdown** in the popout.
3. After 5 minutes with no activity, the computer powers off.

To cancel, click **Disarm** or close VS Code.

The popout and panel show the quiet timer and what is still running. In the last minute the status bar timer turns red with a warning icon, and a warning dialog offers **Disarm**.

## Safety

- Shutdown only runs after you arm it.
- Closing VS Code, reloading the window or disabling the extension stops the watchdog.
- No network requests or telemetry. History stays on your computer.
