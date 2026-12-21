import plugin from "@opencode/plugin"
import ui from "@opencode/ui"
import { rpcID } from "./todos.ts"
import type { NewTodo, Todo, TodoCompletion, TodoEdit, TodoList, TodoMove } from "./todos.ts"

type ProjectView = {
  directory: string
  server: string
  list?: TodoList
  loadError?: string
  read?: object
  saving: boolean
  editing?: string
  showCompleted: boolean
  pendingAdd?: NewTodo
}

type Mutation =
  | ["add", NewTodo]
  | ["edit", TodoEdit]
  | ["setCompleted", TodoCompletion]
  | ["move", TodoMove]
  | ["remove", Pick<Todo, "id">]

export default plugin.defineWindow((ctx) => {
  const { App, Dialog, Layout, Menu, Server, System, Toast } = ctx.services
  const changed = ctx.CreateSignal()
  const quickAdd = ctx.CreateEditor()
  const editTitle = ctx.CreateEditor()
  const editDetails = ctx.CreateEditor()

  let project: ProjectView | undefined

  function followRoute() {
    const route = App.Route()
    const directory = route.kind === "session" ? route.directory : undefined
    const server = route.server ?? "local"
    if (directory === project?.directory && (!project || server === project.server)) return

    quickAdd.SetText("")
    editTitle.SetText("")
    editDetails.SetText("")
    project = directory ? { directory, server, saving: false, showCompleted: false } : undefined
    changed.Fire()
  }

  function refreshVisible() {
    if (project && Layout.PanelState("list") === "visible") void refresh(project)
  }

  function request(current: ProjectView, method: string, input: object) {
    return Server.RpcAsync(rpcID, method, input, {
      server: current.server,
      directory: current.directory,
    })
  }

  async function refresh(current: ProjectView) {
    const read = {}
    current.read = read
    try {
      let response = await request(current, "list", {})
      // On a cold location the server can answer before its configured plugins finish loading.
      for (let retry = 0; retry < 3 && response.json?.type === "rpc.unavailable"; retry++) {
        await task.wait(0.35)
        if (current !== project || current.read !== read) return
        response = await request(current, "list", {})
      }
      if (current !== project || current.read !== read) return
      const list = response.json?.output
      if (response.ok && Array.isArray(list?.todos)) {
        current.list = list as TodoList
        if (current.editing && !current.list.todos.some((todo) => todo.id === current.editing)) {
          current.editing = undefined
        }
        current.loadError = undefined
      } else {
        current.loadError = response.json?.message ?? response.error ?? "Could not load the project list."
      }
    } catch {
      if (current !== project || current.read !== read) return
      current.loadError = "Could not reach the OpenCode server."
    }
    changed.Fire()
  }

  async function save(current: ProjectView, ...[method, input]: Mutation): Promise<boolean> {
    if (current !== project || !current.list || current.loadError || current.saving) return false
    current.saving = true
    changed.Fire()
    try {
      const response = await request(current, method, input)
      if (!response.ok) {
        if (current === project) Toast.Error("Todo could not be saved", response.json?.message ?? response.error)
        return false
      }
      return current === project
    } catch {
      if (current === project) Toast.Error("Todo could not be saved", "Could not reach the OpenCode server.")
      return false
    } finally {
      if (current === project) {
        await refresh(current)
        current.saving = false
        changed.Fire()
      }
    }
  }

  async function add(current: ProjectView) {
    const title = quickAdd.Text().trim()
    if (!title || current !== project || current.saving) return
    const draft = current.pendingAdd?.title === title
      ? current.pendingAdd
      : { id: System.RandomId(), title }
    // Keep the ID if the response is lost, so submitting again won't add a duplicate.
    current.pendingAdd = draft
    if (await save(current, "add", draft) && project === current) {
      current.pendingAdd = undefined
      quickAdd.SetText("")
    }
  }

  function startEditing(current: ProjectView, todo: Todo) {
    if (current !== project || current.saving || current.loadError) return
    current.editing = todo.id
    editTitle.SetText(todo.title)
    editDetails.SetText(todo.details ?? "")
    changed.Fire()
    task.spawn(async () => {
      await task.wait()
      if (current === project && current.editing === todo.id && Layout.PanelState("list") === "visible") {
        Layout.Focus("todo-title")
      }
    })
  }

  function closeEditor(current: ProjectView) {
    current.editing = undefined
    changed.Fire()
  }

  async function saveEdit(current: ProjectView, id: string) {
    const title = editTitle.Text().trim()
    if (title && await save(current, "edit", { id, title, details: editDetails.Text().trim() })) {
      closeEditor(current)
    }
  }

  async function openTodoMenu(current: ProjectView, todo: Todo, { x, y }: UiEvent) {
    if (current !== project || current.saving || current.loadError) return
    const choice = await Menu.OpenAsync({
      x,
      y,
      label: "Todo actions",
      items: [{ id: "delete", title: "Delete", icon: "trash-todo", danger: true }],
    })
    if (choice !== "delete" || current !== project) return

    const confirmed = await Dialog.ConfirmAsync({
      title: "Delete todo?",
      body: todo.title,
      confirmLabel: "Delete",
      destructive: true,
    })
    if (confirmed) await save(current, "remove", { id: todo.id })
  }

  async function openList() {
    followRoute()
    const current = project
    if (current) {
      await refresh(current)
      await task.wait()
      if (current === project && current.list && !current.editing && Layout.PanelState("list") === "visible") {
        Layout.Focus("todo-quick-add")
      }
    }
  }

  function toggle() {
    if (App.Route().kind === "session") Layout.TogglePanel("list")
  }

  function renderEditor(current: ProjectView, todo: Todo, busy: boolean) {
    return ui.frame({
      key: todo.id, direction: "col", w: "full", pad: 8, gap: 8, fill: "surface-1", radius: 8,
      onContextMenu: (event) => openTodoMenu(current, todo, event),
    }, [
      ui.field({
        key: "todo-title", editor: editTitle, w: "full", label: "Todo text", placeholder: "Todo text",
        readOnly: busy, onSubmit: () => saveEdit(current, todo.id),
      }),
      ui.field({
        key: "todo-details", editor: editDetails, w: "full", label: "Details", placeholder: "Details (optional)",
        multiline: true, readOnly: busy, onSubmit: () => saveEdit(current, todo.id),
      }),
      ui.row({ gap: 6 }, [
        ui.button({ text: "Save", size: "small", variant: "primary", disabled: busy, onPress: () => saveEdit(current, todo.id) }),
        ui.button({ text: "Cancel", size: "small", variant: "ghost", disabled: current.saving, onPress: () => closeEditor(current) }),
      ]),
    ])
  }

  async function dropTodo(current: ProjectView, targetID: string, event: UiEvent) {
    const id = event.data
    const todos = current.list?.todos
    if (!id || id === targetID || !todos || !event.placement) return
    const sourceIndex = todos.findIndex((todo) => todo.id === id)
    const targetIndex = todos.findIndex((todo) => todo.id === targetID)
    if (sourceIndex < 0 || targetIndex < 0) return

    // Dropping in the middle moves the source past the target in the drag direction.
    const after = event.placement === "after" || (event.placement === "inside" && sourceIndex < targetIndex)
    await save(current, "move", { id, targetID, placement: after ? "after" : "before" })
  }

  function renderTodo(current: ProjectView, todo: Todo, busy: boolean, reorderable: boolean) {
    if (current.editing === todo.id) return renderEditor(current, todo, busy)

    const action = todo.completed ? "Reopen" : "Complete"
    const group = `${current.list?.projectKey}:${todo.completed ? "completed" : "open"}`
    const row = ui.row({ key: "row", w: "full", gap: 4, align: "start" }, [
      ui.checkbox({
        text: "", label: `${action}: ${todo.title}`, help: action, mt: 4,
        checked: todo.completed, disabled: busy,
        onChange: async (event) => {
          if (event.checked !== undefined) {
            await save(current, "setCompleted", { id: todo.id, completed: event.checked })
          }
        },
      }),
      ui.col({
        grow: 1, shrink: true, px: 6, py: 4, gap: 3, radius: 5, hover: "surface-1",
        role: "button", focusable: true, label: `Edit: ${todo.title}`, disabled: busy,
        onPress: () => startEditing(current, todo),
      }, [
        ui.text(todo.title, { wrap: true, color: todo.completed ? "text-weak" : "text-base" }),
        ...(todo.details ? [ui.text(todo.details, { wrap: true, size: 12, color: "text-weak" })] : []),
      ]),
      reorderable && ui.dragItem({
        key: "grip", group, data: todo.id, label: todo.title, help: "Drag to reorder", cursor: "grab",
        disabled: busy,
      }, [ui.icon("grip", { size: 16, m: 4, color: "text-weak" })]),
    ])
    return ui.frame({
      key: todo.id, w: "full",
      onContextMenu: (event) => openTodoMenu(current, todo, event),
    }, [
      row,
      // Drop zones take part in drag hit testing without taking ordinary clicks.
      reorderable && ui.dropZone({
        key: `drop-${todo.id}`, group, pin: { top: 0, right: 0, bottom: 0, left: 0 },
        disabled: busy,
        onDrop: (event) => dropTodo(current, todo.id, event),
      }),
    ])
  }

  App.RouteChanged.Connect(() => {
    followRoute()
    refreshVisible()
  })
  Server.Connected.Connect((connected) => {
    if (connected) refreshVisible()
  })
  Server.OnEvent(`rpc.${rpcID}.changed`).Connect((event) => {
    if (project?.list && event.data?.projectKey === project.list.projectKey) refreshVisible()
  })

  ctx.AddCommand({
    id: "toggle",
    title: "Toggle Project Todos",
    run: toggle,
  })
  ctx.AddTitlebarItem({
    id: "toggle",
    alwaysInTitlebar: true,
    show: () => {
      if (App.Route().kind !== "session") return null
      return {
        label: "Todos", title: "Toggle Project Todos", icon: "circle-check",
        pressed: Layout.PanelState("list") === "visible",
      }
    },
    run: toggle,
  })

  ctx.AddPanel({
    id: "list",
    title: "Project Todos",
    icon: "circle-check",
    width: 320,
    mobile: { title: "Project Todos", icon: "circle-check", kind: "drawer", order: 20 },
    onFocus: () => { void openList() },
    render: (view, props) => {
      const version = changed.Version()
      const editors = `${quickAdd.Version()}:${editTitle.Version()}:${editDetails.Version()}`
      const server = App.Route().server ?? "local"

      return view.Memo("project-todos", `${version}:${server}:${props.directory}:${editors}`, () => {
        const current = project?.server === server && project.directory === props.directory ? project : undefined
        const todos = current?.list?.todos ?? []
        const active = todos.filter((todo) => !todo.completed)
        const completed = todos.filter((todo) => todo.completed)
        const busy = !current || current.saving || Boolean(current.loadError)
        const body = []
        if (!current) {
          body.push(ui.text("Open a project to see its todos.", { color: "text-weak" }))
        } else {
          body.push(ui.field({
            key: "todo-quick-add", editor: quickAdd, w: "full", label: "Add a todo", placeholder: "Add a todo…",
            readOnly: busy || !current.list, onSubmit: () => add(current),
          }))
          if (current.loadError) {
            body.push(ui.text(current.loadError, { color: "status-danger", wrap: true }))
            body.push(ui.button({ text: "Retry", size: "small", onPress: () => refresh(current) }))
          } else if (!current.list) {
            body.push(ui.text("Loading todos…", { color: "text-weak" }))
          }
          if (current.list) {
            const rows = active.map((todo) => renderTodo(current, todo, busy, active.length > 1))
            if (!rows.length) rows.push(ui.text("No open todos.", { color: "text-weak" }))
            if (completed.length) {
              rows.push(ui.collapsible({
                key: "completed", title: "Completed", badge: String(completed.length),
                open: current.showCompleted, ghost: true, size: "small",
                onToggle: (event) => {
                  current.showCompleted = event.open === true
                  changed.Fire()
                },
              }, current.showCompleted ? completed.map((todo) => renderTodo(current, todo, busy, completed.length > 1)) : []))
            }
            body.push(ui.col({ key: current.list.projectKey, w: "full", grow: 1, shrink: true, gap: 4, scrollY: true }, rows))
          }
        }
        return ui.col({ w: "full", h: "full", pad: 14, gap: 12, fill: "bg-base" }, body)
      })
    },
  })

  followRoute()
  refreshVisible()
})
