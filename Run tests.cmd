@echo off
rem Runs the gameplay tests without a window.
"C:\_PC APPS\Godot\Godot_v4.8-stable_win64_console.exe" --headless --path "%~dp0." res://tests/tests.tscn
pause
