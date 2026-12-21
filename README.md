# Project Todos for OpenCode Desktop

In an OpenCode Desktop conversation, click the circled checkmark at the upper right of the title bar (**Toggle Project Todos**) to show the list. Drag the divider to adjust the panel’s width. Type a todo and press Enter to add it at the top. Click its text to edit it or add optional **Details**. Check it off to move it to **Completed**, or uncheck it there to reopen it. Drag the dotted handle to reorder items within a section.

To delete a todo in either section, right-click it, choose **Delete**, and confirm.

OpenCode saves the list on the server across restarts. Sessions and Git worktrees of the same project see the same list. To read it in chat, ask “What’s left on my project todo list?” or ask explicitly for `project_todos.list`. The tool is read-only and shows open todos by default; ask for completed items to include them.

## Install locally

This plugin targets OpenCode 2.6.6 and Desktop GUI contract 1.22. Run `npm ci` in this folder. Then open this project in OpenCode Desktop; the included `opencode.jsonc` loads the plugin for this folder. Approve **Project Todos** when Desktop asks.

If you see the `project-todos` badge in session details but no circled checkmark, open **Settings → Extensions → Plugins** while the project’s session is selected. Find the **Project Todos** row with the switch. Turn it on and click **Enable** in the approval dialog. The badge reports the server plugin’s status; Desktop approval enables the panel.

If Settings only shows the server’s inventory and there is no switch, install the GUI files locally on the machine running Desktop. From this checkout on that machine:

```sh
dest="$HOME/.config/opencode/plugins/project-todos-desktop"
mkdir -p "$dest"
cp gui/plugin.toml gui/init.ts gui/todos.ts gui/tsconfig.json "$dest/"
cp -R gui/icons "$dest/"
```

Quit and reopen Desktop and approve **Project Todos** when prompted. Keep the existing project configuration on the server: the local Desktop panel still reads and writes that server’s project list. Recopy the GUI files when updating the checkout if you use this fallback.

To enable it in other projects, add the absolute path to this folder to the `plugins` array in your global `~/.config/opencode/opencode.jsonc` (or in the target project's config):

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": ["/absolute/path/to/oc2_todo"]
}
```

Run `npm run check` to type-check the server and Desktop components.
