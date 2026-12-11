' Starts Fishbowl (dev build) without a console window. Plan 2's installer replaces this.
Set sh = CreateObject("WScript.Shell")
sh.CurrentDirectory = CreateObject("Scripting.FileSystemObject").GetParentFolderName(CreateObject("Scripting.FileSystemObject").GetParentFolderName(WScript.ScriptFullName))
sh.Run "cmd /c npm run dev", 0, False
