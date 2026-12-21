import { createHash } from "node:crypto"
import { Plugin } from "@opencode/plugin"
import type { NewTodo, Todo, TodoCompletion, TodoEdit, TodoMove } from "../gui/todos.ts"
import { rpcID } from "../gui/todos.ts"
import { ProjectTodos } from "./rpc.ts"

// Locations in the same project use the same storage key and write queue.
const writes = new Map<string, Promise<void>>()

export default Plugin.define({
  id: rpcID,
  async setup(ctx) {
    const root = ctx.location.project.canonical || ctx.location.project.directory || ctx.location.directory
    const projectKey = createHash("sha256").update(root).digest("hex")
    const key = `todos-${projectKey}`

    async function readTodos(): Promise<Todo[]> {
      // Older lists were stored oldest first. Keep the disk order reversed from display order.
      const saved = await ctx.storage.get(key) as Todo[] | undefined
      return saved?.slice().reverse() ?? []
    }

    function change(update: (todos: Todo[]) => boolean) {
      const write = (writes.get(key) ?? Promise.resolve()).then(async () => {
        const todos = await readTodos()
        if (update(todos)) {
          await ctx.storage.set(key, todos.reverse())
          await registration.events.emit("changed", { projectKey })
        }
      })
      const tail = write.catch(() => {})
      writes.set(key, tail)
      return write.finally(() => {
        if (writes.get(key) === tail) writes.delete(key)
      })
    }

    const registration = await ctx.rpc.register(ProjectTodos, {
      list: async () => ({ projectKey, todos: await readTodos() }),
      add: async (input, call) => {
        const { id, title } = input as NewTodo
        const text = title.trim()
        if (!text) throw call.error("invalid_title", "Enter a todo title.", {})
        await change((todos) => {
          if (todos.some((todo) => todo.id === id)) return false
          todos.unshift({ id, title: text, completed: false })
          return true
        })
        return {}
      },
      edit: async (input, call) => {
        const { id, title, details } = input as TodoEdit
        const text = title.trim()
        if (!text) throw call.error("invalid_title", "Enter a todo title.", {})
        await change((todos) => {
          const todo = todos.find((item) => item.id === id)
          if (!todo) throw call.error("not_found", "This todo no longer exists.", {})
          todo.title = text
          const note = details.trim()
          if (note) todo.details = note
          else delete todo.details
          return true
        })
        return {}
      },
      setCompleted: async (input, call) => {
        const { id, completed } = input as TodoCompletion
        await change((todos) => {
          const todo = todos.find((item) => item.id === id)
          if (!todo) throw call.error("not_found", "This todo no longer exists.", {})
          if (todo.completed === completed) return false
          todo.completed = completed
          return true
        })
        return {}
      },
      move: async (input, call) => {
        const { id, targetID, placement } = input as TodoMove
        await change((todos) => {
          const from = todos.findIndex((todo) => todo.id === id)
          const target = todos.findIndex((todo) => todo.id === targetID)
          if (from < 0 || target < 0) throw call.error("not_found", "This todo no longer exists.", {})
          if (from === target) return false
          if (todos[from].completed !== todos[target].completed) {
            throw call.error("different_sections", "Reorder todos within the same section.", {})
          }

          // Remove the source before inserting, so a forward move shifts the target's index.
          const insertion = target - Number(from < target) + Number(placement === "after")
          if (insertion === from) return false
          const [todo] = todos.splice(from, 1)
          todos.splice(insertion, 0, todo)
          return true
        })
        return {}
      },
      remove: async (input) => {
        const { id } = input as Pick<Todo, "id">
        await change((todos) => {
          const index = todos.findIndex((todo) => todo.id === id)
          if (index < 0) return false
          todos.splice(index, 1)
          return true
        })
        return {}
      },
    })

    await ctx.tool.transform((editor) => {
      editor.namespace({
        name: "project_todos",
        description: "The user's saved OpenCode Desktop todo list for this project.",
      })
      editor.add({
        name: "list",
        description: "Read the current project's saved todos and their optional details. Use when asked about project todos.",
        input: {
          type: "object",
          properties: { includeCompleted: { type: "boolean", description: "Include completed todos (default: false)." } },
          additionalProperties: false,
        },
        options: { namespace: "project_todos", codemode: true },
        execute: async (input) => {
          const { includeCompleted } = input as { includeCompleted?: boolean }
          const todos = (await readTodos()).filter((todo) => includeCompleted || !todo.completed)
          return {
            content: todos.length ? JSON.stringify(todos, null, 2) : "No matching project todos.",
          }
        },
      })
    })
  },
})
